using System.Text.Json;

namespace Collector;

public record Operation(string Code, double Value, bool IsCommand = false);

public record Command(int? IdSitrad, int? ModelId, string Action, JsonElement Value)
{
    public Operation? Translate()
    {
        if (IdSitrad is null or < 0 || ModelId is null or < 0) return null;
        if (Value.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            var active = Value.GetBoolean();
            return (Action, ModelId) switch
            {
                ("SET_FAN", 72) => new("F21", active ? 7 : 4),
                ("SET_DEFROST", 73) => new("INV", active ? 0 : 1, true),
                ("SET_DEFROST", 72) => new("DEFR", 0, true),
                _ => null
            };
        }
        if (Value.ValueKind != JsonValueKind.Number || !Value.TryGetDouble(out var number)
            || !double.IsFinite(number)) return null;
        return (Action, ModelId) switch
        {
            ("SET_DIFFERENTIAL", 72) => new("F02", number),
            ("SET_DIFFERENTIAL", 73) => new("F05", number),
            ("SET_SETPOINT", _) => new(ModelId switch { 72 => "F31", 73 => "SET", _ => "F01" }, number),
            _ => null
        };
    }
}
