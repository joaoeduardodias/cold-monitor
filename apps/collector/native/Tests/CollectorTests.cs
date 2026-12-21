using System.Text.Json;
using Collector;
using Xunit;

public sealed class CollectorTests : IDisposable
{
    readonly Guid org = Guid.NewGuid();
    readonly string root = Directory.CreateTempSubdirectory().FullName;
    public void Dispose() => Directory.Delete(root, true);

    [Theory]
    [InlineData(67, "GasPressure", "PRESSURE", "CurrentSetpoint")]
    [InlineData(72, "Sensor1", "TEMPERATURE", "CurrentSetpoint")]
    [InlineData(73, "Temperature", "TEMPERATURE", "FncSetpoint")]
    [InlineData(78, "Temperature", "TEMPERATURE", "Setpoint1RelativeTemp")]
    public void MapsZeroAndModelSpecificFields(int model, string code, string type, string point)
    {
        var instrument = new Instrument(2, "Câmara 1", model);
        var result = instrument.Map(org, "camara-1", new()
        {
            [code] = JsonSerializer.SerializeToElement(0),
            [point] = JsonSerializer.SerializeToElement(-4),
            ["ProcessStatus"] = JsonSerializer.SerializeToElement("7")
        });
        Assert.Equal(0, result?.Value);
        Assert.Equal(type, result?.Type);
        Assert.Equal(-4, result?.SetPoint);
        Assert.Equal("Refrigeração", result?.Status);
    }

    [Theory]
    [InlineData("""{"Temperature":1,"IsErrorS1":true}""")]
    [InlineData("""{"Temperature":1,"IsSensorError":true}""")]
    [InlineData("""{"Temperature":"4"}""")]
    [InlineData("{}")]
    public void RejectsInvalidSamples(string json) =>
        Assert.Null(new Instrument(1, "Probe", 73).Map(org, "probe",
            JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(json)!));

    [Fact]
    public void QueueSurvivesRestartAndRejectsCrossTenantData()
    {
        var reading = new Instrument(1, "Probe", 72).Map(org, "probe",
            new() { ["Sensor1"] = JsonSerializer.SerializeToElement(-2) })!;
        var queue = new Outbox(root, org);
        queue.Add([reading]);
        queue.Add([reading with { Value = 2 }]);
        var recovered = new Outbox(root, org);
        var first = recovered.Next()!;
        Assert.Equal(-2, Assert.Single(first.Payload).Value);
        recovered.Confirm(Guid.NewGuid());
        Assert.Equal(first.BatchId, recovered.Next()?.BatchId);
        recovered.Confirm(first.BatchId);
        Assert.Equal(2, Assert.Single(recovered.Next()!.Payload).Value);
        var other = new Outbox(root, Guid.NewGuid());
        Assert.Null(other.Next());
        Assert.Throws<InvalidDataException>(() => other.Add([reading]));
        Assert.Throws<InvalidDataException>(() => queue.Add([]));
        Assert.Throws<InvalidDataException>(() => queue.Add(Enumerable.Repeat(reading, 1001).ToArray()));
    }

    [Theory]
    [InlineData(72, "SET_FAN", "true", "F21", 7)]
    [InlineData(72, "SET_DEFROST", "false", "DEFR", 0)]
    [InlineData(73, "SET_DEFROST", "false", "INV", 1)]
    [InlineData(73, "SET_SETPOINT", "-3", "SET", -3)]
    [InlineData(72, "SET_SETPOINT", "0", "F31", 0)]
    [InlineData(78, "SET_SETPOINT", "3", "F01", 3)]
    [InlineData(73, "SET_DIFFERENTIAL", "2", "F05", 2)]
    [InlineData(72, "SET_DIFFERENTIAL", "1", "F02", 1)]
    public void MapsCommands(int model, string action, string json, string code, double value)
    {
        var request = new Command(1, model, action, JsonSerializer.Deserialize<JsonElement>(json)).Translate();
        Assert.Equal(code, request?.Code);
        Assert.Equal(value, request?.Value);
    }

    [Fact]
    public void RejectsUnknownCommandsWrongTypesAndBadPasswords()
    {
        var value = JsonSerializer.SerializeToElement(true);
        Assert.Null(new Command(1, 73, "SET_FAN", value).Translate());
        Assert.Null(new Command(1, 72, "SET_SETPOINT", value).Translate());
        Assert.Null(new Command(1, 72, "OTHER", value).Translate());
        var device = new Device(org, "issued", "stop");
        Assert.False(device.CanStop(" "));
        Assert.False(device.CanStop("wrong"));
        Assert.True(device.CanStop(" stop "));
        Assert.False((device with { StopPassword = "" }).CanStop(""));
        Assert.Throws<InvalidDataException>(() => device.Refresh(new(Guid.NewGuid(), "other", "stop")));
    }

    [Fact]
    public void ProvisioningIsOneTimeAndEndpointsAreValidated()
    {
        var file = Path.Combine(root, "config.json");
        File.WriteAllText(file, """{"setupToken":"once"}""");
        var settings = Settings.LoadDefaults(root);
        Assert.Equal("once", settings.SetupToken);
        var saved = settings.Activate(new(org, "issued", "stop"));
        Assert.Null(saved.SetupToken);
        Assert.Equal(saved, saved.Provision(file));
        Assert.Throws<InvalidDataException>(() => Settings.Endpoint("http://example.com", false));
        Assert.Throws<InvalidDataException>(() => Settings.Endpoint("file:///tmp", false));
        Assert.Throws<InvalidDataException>(() => Settings.Endpoint("https://user@host", false));
        Assert.Equal("ws", Settings.Endpoint("ws://localhost:3333/ws/agent", true).Scheme);
    }
}
