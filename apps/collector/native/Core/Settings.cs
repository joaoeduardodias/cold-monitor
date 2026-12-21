using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Collector;

public sealed record Device(Guid OrganizationId, string Token, string StopPassword)
{
    public bool CanStop(string password) => !string.IsNullOrWhiteSpace(StopPassword) &&
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(StopPassword.Trim()),
            Encoding.UTF8.GetBytes(password.Trim()));

    public Device Refresh(Device next)
    {
        if (OrganizationId != Guid.Empty && next.OrganizationId != OrganizationId)
            throw new InvalidDataException("Organization mismatch");
        var updated = next with { StopPassword = next.StopPassword ?? StopPassword };
        if (updated.OrganizationId == Guid.Empty || string.IsNullOrWhiteSpace(updated.Token)
            || string.IsNullOrWhiteSpace(updated.StopPassword))
            throw new InvalidDataException("Incomplete device credentials");
        return updated;
    }

    public override string ToString() => $"Device {OrganizationId}";
}

public sealed record Settings(string Url, string User, string Password, string? SetupToken = null,
    Device? Device = null, string? ProvisioningKey = null)
{
    public override string ToString() => "Collector settings";
    public Settings Activate(Device device) => this with { Device = device, SetupToken = null };

    public Settings Edit(string url, string user, string password, string setup)
    {
        url = url.Trim().TrimEnd('/');
        user = user.Trim();
        setup = setup.Trim();
        Endpoint(url, false);
        if (password.Length == 0 && url == Url.TrimEnd('/') && user == User) password = Password;
        if (string.IsNullOrWhiteSpace(password) || user.Length == 0 || user.Contains(':'))
            throw new InvalidDataException("Invalid credentials");
        return this with
        {
            Url = url, User = user, Password = password,
            SetupToken = setup.Length == 0 ? SetupToken : setup,
            Device = setup.Length == 0 ? Device : null
        };
    }

    public static Uri Endpoint(string address, bool socket)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) || uri.Host.Length == 0
            || uri.UserInfo.Length + uri.Query.Length + uri.Fragment.Length != 0 ||
            !(uri.Scheme == (socket ? "wss" : "https") || uri.IsLoopback && uri.Scheme == (socket ? "ws" : "http")))
            throw new InvalidDataException("Invalid endpoint");
        return uri;
    }

    public static Settings LoadDefaults(string root) =>
        new Settings(Environment.GetEnvironmentVariable("SITRAD_API_URL") ?? "",
            Environment.GetEnvironmentVariable("SITRAD_API_USERNAME") ?? "",
            Environment.GetEnvironmentVariable("SITRAD_API_PASSWORD") ?? "").Provision(Path.Combine(root, "config.json"));

    public Settings Provision(string file)
    {
        if (!File.Exists(file)) return this;
        using var json = JsonDocument.Parse(File.ReadAllBytes(file));
        var data = json.RootElement;
        static string? Read(JsonElement data, string key) =>
            data.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
            && value.GetString()?.Trim() is { Length: > 0 } text ? text : null;
        var setup = Read(data, "setupToken");
        var token = setup ?? Read(data, "token") ?? Read(data, "deviceToken") ?? Read(data, "device_token");
        if (token == null) return this;
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
        if (key == ProvisioningKey) return this;
        var id = Read(data, "organizationId") ?? Read(data, "organization_id") ?? Read(data, "orgId")
            ?? (data.TryGetProperty("organization", out var org) ? Read(org, "id") : null);
        return this with
        {
            SetupToken = setup,
            ProvisioningKey = key,
            Device = setup != null ? null : new(id == null ? Guid.Empty : Guid.Parse(id), token, Read(data, "stopPassword") ?? "")
        };
    }
}
