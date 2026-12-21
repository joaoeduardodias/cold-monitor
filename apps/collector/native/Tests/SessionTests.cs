using System.Net.WebSockets;
using System.Text.Json;
using Collector;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Xunit;

public sealed class SessionTests
{
    [Fact]
    public async Task ActivatesPollsAndDeliversOnlyAfterAuthentication()
    {
        var builder = WebApplication.CreateBuilder(["--hostBuilder:reloadConfigOnChange=false"]);
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        await using var server = builder.Build();
        server.UseWebSockets();
        var org = Guid.NewGuid();
        var delivered = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        var failures = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        var command = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var ct = timeout.Token;
        server.MapPost("/devices/auth/login", (JsonElement body) =>
            Results.Json(new { organizationId = org, token = body.GetProperty("setupToken").GetString() + "-issued", stopPassword = "stop" }));
        server.MapGet("/instruments", (HttpContext context) =>
            context.Request.Headers.Authorization.ToString() == "Basic dTpw"
            ? Results.Json(new { results = new[] { 2, 1, 3 }.Select(id => new { id, name = "Câmara", modelId = 73 }) })
            : Results.Unauthorized());
        server.MapGet("/instruments/{id:int}/values", (int id) =>
            id == 3 ? Results.StatusCode(503) : Results.Json(new
            {
                results = new[] { new { code = "Temperature", values = new[] { new { value = -4, isEnabled = id == 2 } } } }
            }));
        server.MapPost("/instruments/2/functions", (JsonElement body) => { command.TrySetResult(body); });
        server.Map("/ws/agent", async context =>
        {
            using var socket = await context.WebSockets.AcceptWebSocketAsync();
            async Task<JsonElement> Receive()
            {
                byte[] buffer = new byte[8192];
                var result = await socket.ReceiveAsync(buffer, ct);
                return JsonSerializer.Deserialize<JsonElement>(buffer.AsSpan(0, result.Count));
            }
            async Task Send(object message) => await socket.SendAsync(JsonSerializer.SerializeToUtf8Bytes(message), WebSocketMessageType.Text, true, ct);
            var auth = await Receive();
            if (auth.GetProperty("type").GetString() != "AUTH" ||
                auth.GetProperty("payload").GetProperty("deviceToken").GetString() != "once-issued")
            {
                await Send(new { type = "AUTH_ERROR" });
                return;
            }
            await Send(new { type = "AUTH_OK", payload = new { organizationId = org, token = "rotated", stopPassword = "new" } });
            await Send(new { type = "INSTRUMENT_COMMAND", payload = new { idSitrad = 2, modelId = 73, action = "SET_SETPOINT", value = -5 } });
            while (!context.RequestAborted.IsCancellationRequested)
            {
                var message = await Receive();
                if (message.GetProperty("type").GetString() == "INSTRUMENT_FAILURES")
                    failures.TrySetResult(message.GetProperty("payload"));
                else
                {
                    await Send(new { type = "READING_ACK", batchId = message.GetProperty("batchId") });
                    delivered.TrySetResult(message);
                }
            }
        });
        await server.StartAsync(ct);
        var url = server.Urls.Single();
        var root = Directory.CreateTempSubdirectory().FullName;
        try
        {
            using var client = new HttpClient { BaseAddress = new(url) };
            var device = await Agent.Login(client, "once", ct);
            Assert.Equal(org, device.OrganizationId);
            var address = new Uri(url.Replace("http:", "ws:") + "/ws/agent");
            using var sitrad = Sitrad.Connect(new(url), "u", "p", null);
            var saved = new TaskCompletionSource<Device>(TaskCreationOptions.RunContinuationsAsynchronously);
            var agent = new Agent(sitrad, address, root, d => saved.TrySetResult(d), _ => { });
            await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
                agent.Run(device with { Token = "invalid" }, ct));
            var running = agent.Run(device, ct);
            try
            {
                Assert.Equal("rotated", (await saved.Task.WaitAsync(ct)).Token);
                var batch = await delivered.Task.WaitAsync(ct);
                Assert.Equal("INSTRUMENT_READING", batch.GetProperty("type").GetString());
                var reading = Assert.Single(batch.GetProperty("payload").EnumerateArray());
                Assert.Equal("camara-2", reading.GetProperty("slug").GetString());
                Assert.Equal(-4, reading.GetProperty("value").GetDouble());
                var errors = (await failures.Task.WaitAsync(ct)).EnumerateArray().ToArray();
                Assert.Equal(2, errors.Length);
                Assert.True(errors[0].GetProperty("isSensorError").GetBoolean());
                Assert.False(errors[1].GetProperty("isSensorError").GetBoolean());
                Assert.Equal("SET", (await command.Task.WaitAsync(ct)).GetProperty("code").GetString());
                while (Directory.EnumerateFiles(root, "*.json", SearchOption.AllDirectories).Any())
                    await Task.Delay(10, ct);
            }
            finally
            {
                timeout.Cancel();
                await Assert.ThrowsAnyAsync<OperationCanceledException>(() => running);
            }
        }
        finally
        {
            await server.StopAsync();
            Directory.Delete(root, true);
        }
    }
}
