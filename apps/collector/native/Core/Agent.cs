using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text.Json;

namespace Collector;

public sealed class Agent(Sitrad sitrad, Uri address, string root, Action<Device> save, Action<string> status)
{
    Failure[]? failures;
    volatile bool authenticated;

    public static async Task<Device> Login(HttpClient client, string setupToken, CancellationToken ct)
    {
        using var response = await client.PostAsJsonAsync("devices/auth/login", new { setupToken }, ct);
        if ((int)response.StatusCode is 400 or 401 or 403) throw new UnauthorizedAccessException("Activation rejected");
        response.EnsureSuccessStatusCode();
        var device = await response.Content.ReadFromJsonAsync<Device>(Outbox.Json, ct)
            ?? throw new InvalidDataException("Missing device");
        return device.Refresh(device);
    }

    public async Task Run(Device device, CancellationToken ct)
    {
        var current = device;
        Outbox? queue = null;
        using var lifetime = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var token = lifetime.Token;
        Task? polling = null;
        void StartPolling()
        {
            if (polling != null) return;
            queue = new(root, current.OrganizationId);
            polling = Poll(current.OrganizationId, queue, token);
        }

        try
        {
            Settings.Endpoint(address.AbsoluteUri, true);
            if (device.OrganizationId != Guid.Empty && !string.IsNullOrWhiteSpace(device.StopPassword))
                StartPolling();
            while (true)
            {
                token.ThrowIfCancellationRequested();
                using var socket = new ClientWebSocket();
                using var session = CancellationTokenSource.CreateLinkedTokenSource(token);
                try
                {
                    session.CancelAfter(TimeSpan.FromSeconds(20));
                    current = await Authenticate(socket, current, session.Token);
                    Interlocked.Exchange(ref failures, null);
                    save(current);
                    session.CancelAfter(TimeSpan.FromDays(1));
                    authenticated = true;
                    StartPolling();
                    status("Conectado. Enviando medições.");
                    var exchange = Exchange(socket, queue!, session.Token);
                    var completed = await Task.WhenAny(exchange, polling!);
                    await completed;
                }
                catch (Exception e) when (e is WebSocketException or OperationCanceledException)
                {
                    token.ThrowIfCancellationRequested();
                    status(queue == null ? "Reconectando ao servidor…" : "Sem conexão. Guardando medições localmente.");
                }
                finally
                {
                    authenticated = false;
                    session.Cancel();
                    Interlocked.Exchange(ref failures, null);
                }
                if (polling?.IsFaulted == true) await polling;
                await Task.Delay(3000, token);
            }
        }
        finally
        {
            lifetime.Cancel();
            if (polling != null)
            {
                try { await polling; }
                catch (OperationCanceledException) when (token.IsCancellationRequested) { }
            }
        }
    }

    async Task Poll(Guid org, Outbox outbox, CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        do
        {
            try
            {
                var cycle = await sitrad.Poll(org, ct);
                ct.ThrowIfCancellationRequested();
                foreach (var batch in cycle.Readings.Chunk(1000)) outbox.Add(batch);
                if (authenticated) Interlocked.Exchange(ref failures, cycle.Failures);
            }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException
                or InvalidDataException or JsonException)
            {
                // An in-flight HTTP failure must not mask the reason the session was stopped.
                ct.ThrowIfCancellationRequested();
                status("Falha ao consultar o Sitrad. Nova tentativa em andamento.");
            }
        } while (await timer.WaitForNextTickAsync(ct));
    }

    static async Task Send(ClientWebSocket socket, object message, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(10));
        await socket.SendAsync(JsonSerializer.SerializeToUtf8Bytes(message, Outbox.Json),
            WebSocketMessageType.Text, true, timeout.Token);
    }

    sealed record Message(string Type, JsonElement Payload, Guid? BatchId);

    static async Task<Message> Receive(ClientWebSocket socket, CancellationToken ct)
    {
        var bytes = new byte[65536];
        int count = 0;
        while (count < bytes.Length)
        {
            var frame = await socket.ReceiveAsync(bytes.AsMemory(count), ct);
            if (frame.MessageType == WebSocketMessageType.Close)
            {
                if (socket.CloseStatus == WebSocketCloseStatus.PolicyViolation)
                    throw new UnauthorizedAccessException("Device session invalid");
                if (socket.CloseStatusDescription == "Replaced by a new agent connection")
                    throw new InvalidOperationException("Agent replaced");
                throw new WebSocketException("Socket closed");
            }
            if (frame.MessageType != WebSocketMessageType.Text) throw new InvalidDataException("Expected text");
            count += frame.Count;
            if (frame.EndOfMessage)
                return JsonSerializer.Deserialize<Message>(bytes.AsSpan(0, count), Outbox.Json)
                    ?? throw new InvalidDataException("Empty message");
        }
        throw new InvalidDataException("Message too large");
    }

    async Task<Device> Authenticate(ClientWebSocket socket, Device device, CancellationToken ct)
    {
        await socket.ConnectAsync(address, ct);
        var payload = new Dictionary<string, object> { ["token"] = device.Token, ["deviceToken"] = device.Token };
        if (device.OrganizationId != Guid.Empty) payload["organizationId"] = device.OrganizationId;
        await Send(socket, new { type = "AUTH", payload }, ct);
        var reply = await Receive(socket, ct);
        if (reply.Type != "AUTH_OK") throw new UnauthorizedAccessException("Agent authentication rejected");
        return device.Refresh(reply.Payload.Deserialize<Device>(Outbox.Json)
            ?? throw new InvalidDataException("Missing device"));
    }

    async Task Exchange(ClientWebSocket socket, Outbox outbox, CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
        var tick = timer.WaitForNextTickAsync(ct).AsTask();
        var incoming = Receive(socket, ct);
        Guid? pending = null;
        long sent = 0;
        while (true)
        {
            ct.ThrowIfCancellationRequested();
            if (pending == null || Environment.TickCount64 - sent >= 15000)
            {
                if (outbox.Next() is { } batch)
                {
                    await Send(socket, batch, ct);
                    pending = batch.BatchId;
                    sent = Environment.TickCount64;
                }
            }
            if (Interlocked.Exchange(ref failures, null) is { } latest)
                foreach (var payload in latest.Chunk(1000))
                    await Send(socket, new { type = "INSTRUMENT_FAILURES", payload }, ct);

            if (await Task.WhenAny(incoming, tick) == tick)
            {
                await tick;
                tick = timer.WaitForNextTickAsync(ct).AsTask();
                continue;
            }
            var message = await incoming;
            switch (message.Type)
            {
                case "READING_ACK" when message.BatchId is Guid id && pending == id:
                    outbox.Confirm(id);
                    pending = null;
                    status("Conectado. Medições confirmadas.");
                    break;
                case "INSTRUMENT_COMMAND":
                    await Execute(message.Payload, ct);
                    break;
                case "AUTH_ERROR" or "AGENT_ALREADY_RUNNING":
                    throw new UnauthorizedAccessException("Agent rejected");
            }
            incoming = Receive(socket, ct);
        }
    }

    async Task Execute(JsonElement payload, CancellationToken ct)
    {
        try
        {
            var command = payload.Deserialize<Command>(Outbox.Json) ?? throw new InvalidDataException("Missing command");
            await sitrad.Apply(command, ct);
        }
        catch (Exception e) when (!ct.IsCancellationRequested &&
            e is JsonException or HttpRequestException or OperationCanceledException or InvalidDataException)
        {
            status("Não foi possível aplicar o comando no Sitrad.");
        }
    }
}
