using Collector;
using Xunit;

public class RecoveryTests
{
    [Fact]
    public void NeverReplaysMissingValuesAsZero()
    {
        var root = Directory.CreateTempSubdirectory();
        try
        {
            var org = Guid.NewGuid();
            var queue = new Outbox(root.FullName, org);
            File.WriteAllText(Path.Combine(root.FullName, org.ToString(), "pending.json"), $$"""
                {"type":"INSTRUMENT_READING","batchId":"{{Guid.NewGuid()}}","capturedAt":"2026-01-01T00:00:00.000Z",
                "payload":[{"organizationId":"{{org}}","name":"probe","slug":"probe","model":73,"type":"TEMPERATURE",
                "status":"","idSitrad":1,"isFan":false,"error":false,"isSensorError":false,"differential":0,"setPoint":0}]}
                """);
            Assert.Throws<System.Text.Json.JsonException>(() => queue.Next());
        }
        finally { root.Delete(true); }
    }

    [Fact]
    public void CredentialsCannotBeReusedAtANewAddress()
    {
        var settings = new Settings("https://first", "u", "p");
        Assert.Throws<InvalidDataException>(() => settings.Edit("https://other", "u", "", ""));
        Assert.Equal("p", settings.Edit("https://first", "u", "", "").Password);
    }
}
