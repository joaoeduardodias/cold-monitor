namespace Collector;

static class Program
{
    [STAThread]
    static void Main()
    {
        using var mutex = new Mutex(true, @"Local\ColdMonitor.Native", out bool first);
        if (!first) return;
        ApplicationConfiguration.Initialize();
        try
        {
            LoadEnvironment();
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ColdMonitor");
            Application.Run(new MainWindow(new Vault(folder)));
        }
        catch (Exception e)
        {
            System.Diagnostics.Trace.TraceError("Collector startup failed: {0}", e.GetType().Name);
            MessageBox.Show("Não foi possível abrir o coletor. Verifique as configurações e a conta do Windows.",
                "Cold Monitor", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    static void LoadEnvironment()
    {
        foreach (string name in new[] { ".env", ".env.local" })
        {
            var path = Path.Combine(AppContext.BaseDirectory, name);
            if (!File.Exists(path)) continue;
            foreach (var line in File.ReadLines(path))
            {
                var pair = line.Split('=', 2, StringSplitOptions.TrimEntries);
                if (pair.Length == 2 && pair[0] is "COLLECTOR_API_BASE_URL" or "COLLECTOR_WS_URL"
                    or "SITRAD_API_URL" or "SITRAD_API_USERNAME" or "SITRAD_API_PASSWORD" or "SITRAD_CERT_DER")
                    Environment.SetEnvironmentVariable(pair[0], pair[1].Trim('"', (char)39));
            }
        }
    }
}
