using System.Net.WebSockets;
using System.Text.Json;
using Collector;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Xunit;

public class OfflineTests
{
    [Fact]
    public async Task ReconnectReplaysMeasurementsWithoutStaleFailures()
    {
        var builder = WebApplication.CreateBuilder(["--hostBuilder:reloadConfigOnChange=false"]);
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        await using var server = builder.Build();
        server.UseWebSockets();
        var root = Directory.CreateTempSubdirectory();
        var device = new Device(Guid.NewGuid(), "issued", "stop");
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(12));
        var ct = timeout.Token;
        var events = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        server.MapGet("/instruments", () => Results.Json(new
        {
            results = new[] { 1, 2 }.Select(id => new { id, name = "Probe", modelId = 72 })
        }));
        server.MapGet("/instruments/{id:int}/values", (int id) => Results.Json(new
        {
            results = new[] { new { code = "Sensor1", values = new[] { new { value = 0, isInError = id == 2 } } } }
        }));
        server.Map("/ws/agent", async context =>
        {
            using var socket = await context.WebSockets.AcceptWebSocketAsync();
            var bytes = new byte[8192];
            await socket.ReceiveAsync(bytes, ct);
            while (!root.EnumerateFiles("*.json", SearchOption.AllDirectories).Any())
                await Task.Delay(10, ct);
            await Task.Delay(100, ct);
            await socket.SendAsync(JsonSerializer.SerializeToUtf8Bytes(new { type = "AUTH_OK", payload = device },
                new JsonSerializerOptions(JsonSerializerDefaults.Web)), WebSocketMessageType.Text, true, ct);
            var result = await socket.ReceiveAsync(bytes, ct);
            var reading = JsonSerializer.Deserialize<JsonElement>(bytes.AsSpan(0, result.Count));
            await socket.SendAsync(JsonSerializer.SerializeToUtf8Bytes(new
            {
                type = "READING_ACK", batchId = reading.GetProperty("batchId")
            }), WebSocketMessageType.Text, true, ct);
            var next = socket.ReceiveAsync(bytes, ct);
            if (await Task.WhenAny(next, Task.Delay(500, ct)) == next)
                events.TrySetResult("unexpected replay");
            else events.TrySetResult(reading.GetProperty("type").GetString()!);
        });
        await server.StartAsync(ct);
        var url = server.Urls.Single();
        using var sitrad = Sitrad.Connect(new(url), "u", "p", null);
        var socket = new Uri(url.Replace("http:", "ws:") + "/ws/agent");
        var agent = new Agent(sitrad, socket, root.FullName, _ => { }, _ => { });
        var running = agent.Run(device, ct);
        try { Assert.Equal("INSTRUMENT_READING", await events.Task.WaitAsync(ct)); }
        finally
        {
            timeout.Cancel();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => running);
            await server.StopAsync();
            root.Delete(true);
        }
    }
}
