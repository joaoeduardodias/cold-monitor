using System.Text.Json.Serialization;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Collector;

public record Failure(Guid OrganizationId, int IdSitrad, string Name, string Slug, int Model,
    string Type, bool IsSensorError);

public record Reading(
    [property: JsonRequired] Guid OrganizationId,
    [property: JsonRequired] int IdSitrad,
    [property: JsonRequired] string Name,
    [property: JsonRequired] string Slug,
    [property: JsonRequired] int Model,
    [property: JsonRequired] string Type,
    [property: JsonRequired] double Value,
    [property: JsonRequired] string Status,
    [property: JsonRequired] double SetPoint,
    [property: JsonRequired] double Differential,
    [property: JsonRequired] bool IsFan,
    [property: JsonRequired] bool IsSensorError,
    [property: JsonRequired] bool Error);

public record Instrument([property: JsonRequired] int Id, string Name, int ModelId)
{
    public string Type => ModelId == 67 ? "PRESSURE" : "TEMPERATURE";

    public string UniqueSlug(HashSet<string> used)
    {
        var normalized = Name.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var slug = Regex.Replace(Regex.Replace(normalized, @"\p{Mn}", ""), "[^a-z0-9]+", "-").Trim('-');
        if (slug.Length == 0) slug = $"instrument-{Id}";
        while (!used.Add(slug)) slug += $"-{Id}";
        return slug;
    }

    public Reading? Map(Guid org, string slug, Dictionary<string, JsonElement> values)
    {
        bool Flag(string key) => values.GetValueOrDefault(key).ValueKind == JsonValueKind.True;
        double? Number(string key) =>
            values.TryGetValue(key, out var value) && value.ValueKind == JsonValueKind.Number
            && value.TryGetDouble(out var number) && double.IsFinite(number) ? number : null;

        if (ModelId == 67 ? Flag("IsErrorPressureSensor") : Flag("IsSensorError") || Flag("IsErrorS1"))
            return null;
        var sample = Number(ModelId switch { 67 => "GasPressure", 73 or 78 => "Temperature", _ => "Sensor1" });
        if (sample is null) return null;
        var point = Number(ModelId switch
        {
            73 => "FncSetpoint",
            78 => "Setpoint1RelativeTemp",
            _ => "CurrentSetpoint"
        });
        return new(org, Id, Name, slug, ModelId, Type, sample.Value, Status(values), point ?? 0,
            Number("CurrentDifferential") ?? 0, Flag("IsOutputFan"), false, false);
    }

    static string Status(Dictionary<string, JsonElement> values)
    {
        var text = values.GetValueOrDefault("ProcessStatusText");
        if (text.ValueKind == JsonValueKind.String && text.GetString()?.Trim() is { Length: > 0 } label)
            return label;
        var raw = values.GetValueOrDefault("ProcessStatus").ToString().Replace(',', '.');
        if (!double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var status)
            || !double.IsFinite(status)) return "";
        return status switch
        {
            1 => "Online",
            7 => "Refrigeração",
            8 => "Degelo",
            _ => status.ToString(CultureInfo.InvariantCulture)
        };
    }
}
