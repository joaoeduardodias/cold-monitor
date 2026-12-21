using System.Text.Json;

namespace Collector;

public sealed record Batch(string Type, Guid BatchId, DateTime CapturedAt, Reading[] Payload);

public sealed class Outbox(string root, Guid organizationId)
{
    internal static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
    readonly string directory = Directory.CreateDirectory(Path.Combine(root, organizationId.ToString())).FullName;
    readonly Queue<string> files = new();
    (string File, Batch Batch)? head;
    long sequence;

    void Validate(Batch? batch)
    {
        if (batch is not { Type: "INSTRUMENT_READING", Payload.Length: >= 1 and <= 1000 } ||
            batch.BatchId == Guid.Empty || batch.CapturedAt.Kind != DateTimeKind.Utc ||
            organizationId == Guid.Empty || batch.Payload.Any(r => r is null ||
                r.OrganizationId != organizationId || string.IsNullOrWhiteSpace(r.Slug) ||
                string.IsNullOrWhiteSpace(r.Name) || r.Type is not ("PRESSURE" or "TEMPERATURE") ||
                r.Status is null || !double.IsFinite(r.Value) || !double.IsFinite(r.SetPoint) ||
                !double.IsFinite(r.Differential)))
            throw new InvalidDataException("Invalid measurement batch");
    }

    public void Add(Reading[] readings)
    {
        var now = DateTimeOffset.UtcNow;
        var batch = new Batch("INSTRUMENT_READING", Guid.NewGuid(), now.UtcDateTime, readings);
        Validate(batch);
        var path = Path.Combine(directory, $"{now.ToUnixTimeMilliseconds()}-{sequence++:D12}-{batch.BatchId}");
        using (var file = new FileStream(path + ".tmp", FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            JsonSerializer.Serialize(file, batch, Json);
            file.Flush(true);
        }
        File.Move(path + ".tmp", path + ".json");
    }

    // Only the socket loop reads and acknowledges batches. The polling loop publishes via atomic rename.
    public Batch? Next()
    {
        if (head.HasValue) return head.Value.Batch;
        if (files.Count == 0)
            foreach (var file in Directory.EnumerateFiles(directory, "*.json").Order(StringComparer.Ordinal))
                files.Enqueue(file);
        if (!files.TryPeek(out var path)) return null;
        using var stream = File.OpenRead(path);
        var batch = JsonSerializer.Deserialize<Batch>(stream, Json);
        Validate(batch);
        head = (path, batch!);
        return batch;
    }

    public void Confirm(Guid id)
    {
        if (head is not { } pending || pending.Batch.BatchId != id) return;
        File.Delete(pending.File);
        files.Dequeue();
        head = null;
    }
}
