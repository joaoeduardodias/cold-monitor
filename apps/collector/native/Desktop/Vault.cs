using System.Security.Cryptography;
using System.Text.Json;

namespace Collector;

public sealed class Vault(string root)
{
    readonly string path = Path.Combine(root, "settings.dat");
    public string Readings => Path.Combine(root, "readings");

    public Settings Load()
    {
        var folder = AppContext.BaseDirectory;
        if (!File.Exists(path)) return Settings.LoadDefaults(folder);
        var bytes = ProtectedData.Unprotect(File.ReadAllBytes(path), null, DataProtectionScope.CurrentUser);
        try
        {
            var settings = JsonSerializer.Deserialize<Settings>(bytes) ?? throw new InvalidDataException("Invalid settings");
            return settings.Provision(Path.Combine(folder, "config.json"));
        }
        finally { CryptographicOperations.ZeroMemory(bytes); }
    }

    public void Save(Settings settings)
    {
        Directory.CreateDirectory(root);
        var bytes = JsonSerializer.SerializeToUtf8Bytes(settings);
        try
        {
            var encrypted = ProtectedData.Protect(bytes, null, DataProtectionScope.CurrentUser);
            var temp = path + ".tmp";
            using (var file = File.Create(temp))
            {
                file.Write(encrypted);
                file.Flush(true);
            }
            File.Move(temp, path, true);
        }
        finally { CryptographicOperations.ZeroMemory(bytes); }
    }
}
