using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace Collector;

public sealed class Sitrad : IDisposable
{
    readonly HttpClient client;
    Sitrad(HttpClient client) => this.client = client;
    public void Dispose() => client.Dispose();

    public static Sitrad Connect(Uri url, string user, string password, string? certificate)
    {
        Settings.Endpoint(url.AbsoluteUri, false);
        if (string.IsNullOrWhiteSpace(user) || user.Contains(':') || string.IsNullOrWhiteSpace(password))
            throw new InvalidDataException("Invalid Sitrad credentials");
        var handler = new HttpClientHandler { AllowAutoRedirect = false };
        if (!string.IsNullOrEmpty(certificate))
        {
            var expected = Convert.FromBase64String(certificate);
            handler.ServerCertificateCustomValidationCallback = (_, peer, _, _) =>
                peer != null && peer.RawData.AsSpan().SequenceEqual(expected)
                && peer.NotBefore <= DateTime.Now && DateTime.Now <= peer.NotAfter;
        }
        var client = new HttpClient(handler)
        {
            BaseAddress = new(url.AbsoluteUri.TrimEnd('/') + "/"),
            MaxResponseContentBufferSize = 4 * 1024 * 1024,
            Timeout = TimeSpan.FromSeconds(8)
        };
        client.DefaultRequestHeaders.Authorization = new("Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes($"{user}:{password}")));
        return new(client);
    }

    record Envelope<T>(T[] Results, JsonElement Error);
    record Field(string Code, Sample[]? Values);
    record Sample(JsonElement Value, bool IsInError, bool IsFailPayload, bool? IsEnabled);

    async Task<T[]> Get<T>(string path, CancellationToken ct)
    {
        using var response = await client.GetAsync(path, ct);
        response.EnsureSuccessStatusCode();
        var data = await response.Content.ReadFromJsonAsync<Envelope<T>>(Outbox.Json, ct);
        if (data?.Results == null || data.Results.Any(item => item is null)
            || data.Error.ValueKind is not (JsonValueKind.Undefined or JsonValueKind.Null or JsonValueKind.False)
            && data.Error.ToString() != "")
            throw new InvalidDataException("Invalid Sitrad response");
        return data.Results;
    }

    public async Task<Instrument[]> List(CancellationToken ct)
    {
        var list = await Get<Instrument>("instruments", ct);
        if (list.Any(i => string.IsNullOrWhiteSpace(i.Name) || i.Id < 0 || i.ModelId <= 0)
            || list.DistinctBy(i => i.Id).Count() != list.Length)
            throw new InvalidDataException("Invalid Sitrad instruments");
        return list.OrderBy(i => i.Id).ToArray();
    }

    public async Task<(Reading[] Readings, Failure[] Failures)> Poll(Guid org, CancellationToken ct)
    {
        var list = await List(ct);
        var used = new HashSet<string>();
        var readings = new List<Reading>();
        var failures = new List<Failure>();
        foreach (var group in list.Chunk(6))
        {
            var samples = await Task.WhenAll(group.Select(i => Read(i.Id, ct)));
            foreach (var (instrument, fields) in group.Zip(samples))
            {
                var slug = instrument.UniqueSlug(used);
                if (fields != null && instrument.Map(org, slug, fields) is { } reading)
                    readings.Add(reading);
                else failures.Add(new(org, instrument.Id, instrument.Name, slug,
                    instrument.ModelId, instrument.Type, fields != null));
            }
        }
        return (readings.ToArray(), failures.ToArray());
    }

    async Task<Dictionary<string, JsonElement>?> Read(int id, CancellationToken ct)
    {
        try
        {
            var values = new Dictionary<string, JsonElement>();
            foreach (var field in await Get<Field>($"instruments/{id}/values", ct))
                if (!string.IsNullOrEmpty(field.Code) && field.Values?.FirstOrDefault() is
                    { IsEnabled: not false, IsInError: false, IsFailPayload: false } sample)
                    values[field.Code] = sample.Value;
            return values;
        }
        catch (Exception e) when (!ct.IsCancellationRequested &&
            e is HttpRequestException or OperationCanceledException or JsonException or InvalidDataException)
        {
            return null;
        }
    }

    public async Task Apply(Command command, CancellationToken ct)
    {
        var operation = command.Translate() ?? throw new InvalidDataException("Unsupported command");
        var endpoint = operation.IsCommand ? "commands" : "functions";
        object body = operation.IsCommand
            ? new { operation.Code, operation.Value, groupCode = (string?)null, showSpc = true }
            : new { operation.Code, operation.Value, showSpc = true };
        using var response = await client.PostAsJsonAsync($"instruments/{command.IdSitrad}/{endpoint}", body, ct);
        response.EnsureSuccessStatusCode();
    }
}
