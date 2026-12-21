using System.Net.WebSockets;

namespace Collector;

public sealed class MainWindow : Form
{
    readonly Vault vault;
    Settings settings;
    readonly TextBox url = new() { PlaceholderText = "https://servidor:8002/api/v1" };
    readonly TextBox user = new();
    readonly TextBox password = new() { Name = "password", UseSystemPasswordChar = true };
    readonly TextBox setup = new() { Name = "setup", UseSystemPasswordChar = true };
    readonly Label status = new() { AutoSize = true, MaximumSize = new Size(440, 0), ForeColor = Color.MidnightBlue };
    readonly Button toggle = new() { Name = "toggle", AutoSize = true, Text = "Iniciar envio",
        BackColor = Color.FromArgb(26, 87, 200), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
    readonly Button test = new() { Text = "Testar conexão", AutoSize = true };
    readonly ToolStripMenuItem trayToggle = new("Iniciar envio");
    readonly NotifyIcon tray = new() { Text = "Cold Monitor", Icon = SystemIcons.Application };
    readonly ContextMenuStrip menu = new();
    CancellationTokenSource? session;
    bool exitRequested;
    bool busy;

    public MainWindow(Vault vault)
    {
        this.vault = vault;
        settings = vault.Load();
        Text = "Cold Monitor • Coletor";
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Segoe UI", 10);
        BackColor = Color.White;
        ClientSize = new Size(514, 554);
        MinimumSize = Size;
        AutoScaleMode = AutoScaleMode.Dpi;
        var panel = new TableLayoutPanel { Dock = DockStyle.Fill, AutoScroll = true, Padding = new Padding(26), ColumnCount = 1 };
        Controls.Add(panel);
        var header = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Top };
        using var stream = typeof(MainWindow).Assembly.GetManifestResourceStream("logo.png")!;
        using var logo = Image.FromStream(stream);
        header.Controls.Add(new PictureBox { Image = new Bitmap(logo), Size = new Size(44, 44), SizeMode = PictureBoxSizeMode.Zoom });
        header.Controls.Add(new Label { Text = "Coletor Cold Monitor", AutoSize = true, Font = new Font(Font.FontFamily, 16, FontStyle.Bold), Margin = new Padding(8) });
        panel.Controls.Add(header);
        void Field(string label, TextBox input)
        {
            panel.Controls.Add(new Label { Text = label, AutoSize = true, Margin = new Padding(3, 12, 3, 2) });
            input.AccessibleName = label;
            panel.Controls.Add(new InputFrame(input) { Dock = DockStyle.Top });
        }
        Field("Endereço da API do Sitrad", url);
        Field("Usuário do Sitrad", user);
        Field("Senha do Sitrad", password);
        Field("Token de ativação", setup);
        var buttons = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Top, Margin = new Padding(0, 18, 0, 12) };
        buttons.Controls.AddRange([test, toggle]);
        panel.Controls.Add(buttons);
        panel.Controls.Add(status);
        url.Text = settings.Url;
        user.Text = settings.User;
        UpdateHints();
        status.Text = "Envio parado.";
        test.Click += async (_, _) => await Start(true);
        toggle.Click += async (_, _) => await Toggle();
        trayToggle.Click += async (_, _) => await Toggle();
        menu.Items.Add("Configuração", null, (_, _) => Reveal());
        menu.Items.Add(trayToggle);
        menu.Items.Add("Sair", null, (_, _) => Exit());
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += (_, _) => Reveal();
        Shown += (_, _) => tray.Visible = true;
        FormClosing += (_, e) =>
        {
            if (e.CloseReason != CloseReason.UserClosing || exitRequested) return;
            e.Cancel = true;
            Hide();
        };
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            session?.Cancel();
            tray.Dispose();
            menu.Dispose();
        }
        base.Dispose(disposing);
    }

    void Reveal()
    {
        Show();
        WindowState = FormWindowState.Normal;
        Activate();
    }

    void UpdateHints()
    {
        password.PlaceholderText = settings.Password.Length == 0 ? "Informe a senha" : "Senha salva • preencha para substituir";
        setup.PlaceholderText = settings.Device != null ? "Dispositivo vinculado • preencha para trocar" :
            settings.SetupToken != null ? "Token salvo" : "Gere o token na página de download";
    }

    void SetState(bool active, bool pending)
    {
        busy = pending;
        test.Enabled = url.Enabled = user.Enabled = password.Enabled = setup.Enabled = !active && !pending;
        trayToggle.Enabled = toggle.Enabled = !pending;
        trayToggle.Text = toggle.Text = active ? "Parar envio" : "Iniciar envio";
    }

    async Task Toggle()
    {
        if (session == null) await Start(false);
        else Stop(false);
    }

    void Exit()
    {
        if (busy) return;
        if (session != null) Stop(true);
        else
        {
            exitRequested = true;
            Close();
        }
    }

    void Stop(bool exit)
    {
        if (session == null) return;
        Reveal();
        if (string.IsNullOrWhiteSpace(settings.Device?.StopPassword))
        {
            // Before the first authentication there is no polling or stop password yet.
            exitRequested = exit;
            session.Cancel();
            return;
        }
        using var dialog = new Form { Text = "Interromper envio", StartPosition = FormStartPosition.CenterParent,
            BackColor = Color.White, Font = Font, ClientSize = new Size(360, 155), FormBorderStyle = FormBorderStyle.FixedDialog, MinimizeBox = false, MaximizeBox = false };
        var input = new TextBox { UseSystemPasswordChar = true, AccessibleName = "Senha de parada" };
        var field = new InputFrame(input) { Location = new Point(20, 44), MinimumSize = new Size(320, 0) };
        var confirm = new Button { Text = "Confirmar", DialogResult = DialogResult.OK, Bounds = new Rectangle(220, 102, 120, 32) };
        dialog.Controls.AddRange([new Label { Text = "Digite a senha de parada", AutoSize = true, Location = new Point(20, 18) }, field, confirm]);
        dialog.AcceptButton = confirm;
        if (dialog.ShowDialog(this) != DialogResult.OK || session == null) return;
        if (settings.Device?.CanStop(input.Text) != true)
        {
            status.Text = "Senha de parada inválida.";
            return;
        }
        exitRequested = exit;
        SetState(true, true);
        session.Cancel();
    }

    static string? Env(string key) => Environment.GetEnvironmentVariable(key);
#if DEBUG
    const string DefaultApi = "http://localhost:3333";
#else
    const string DefaultApi = "https://api-cold-monitor.onrender.com";
#endif

    async Task Start(bool testing)
    {
        if (session != null || busy) return;
        using var source = new CancellationTokenSource();
        session = source;
        SetState(false, true);
        status.Text = testing ? "Testando conexões…" : "Iniciando coletor…";
        try
        {
            var edited = settings.Edit(url.Text, user.Text, password.Text, setup.Text);
            var api = Settings.Endpoint((Env("COLLECTOR_API_BASE_URL") ?? DefaultApi).TrimEnd('/') + "/", false);
            var socket = Settings.Endpoint(Env("COLLECTOR_WS_URL") ??
                new UriBuilder(api) { Scheme = api.Scheme == "https" ? "wss" : "ws", Path = "/ws/agent" }.Uri.AbsoluteUri, true);
            var pin = edited.Url == Env("SITRAD_API_URL")?.TrimEnd('/') ? Env("SITRAD_CERT_DER") : null;
            using var sitrad = Sitrad.Connect(new(edited.Url), edited.User, edited.Password, pin);
            if (testing)
            {
                source.CancelAfter(TimeSpan.FromSeconds(12));
                await sitrad.List(source.Token);
                using var probe = new ClientWebSocket();
                await probe.ConnectAsync(socket, source.Token);
                status.Text = "Sitrad e servidor acessíveis. A ativação será verificada ao iniciar.";
                return;
            }
            if (edited.SetupToken is { Length: > 0 } token)
            {
                using var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false })
                    { BaseAddress = api, Timeout = TimeSpan.FromSeconds(8), MaxResponseContentBufferSize = 65536 };
                edited = edited.Activate(await Agent.Login(http, token, source.Token));
            }
            if (edited.Device == null)
            {
                status.Text = "Informe o token de ativação.";
                return;
            }
            Save(edited);
            password.Clear();
            setup.Clear();
            UpdateHints();
            SetState(true, false);
            status.Text = "Conectando ao servidor…";
            var agent = new Agent(sitrad, socket, vault.Readings,
                device => Invoke(() => Save(settings.Activate(device))),
                text => Invoke(() => status.Text = text));
            await Task.Run(() => agent.Run(edited.Device, source.Token), source.Token);
        }
        catch (OperationCanceledException) when (source.IsCancellationRequested)
        {
            status.Text = testing ? "O teste excedeu o tempo limite." : "Envio interrompido.";
        }
        catch (Exception e)
        {
            System.Diagnostics.Trace.TraceError("Collector stopped: {0}", e.GetType().Name);
            status.Text = e switch
            {
                UnauthorizedAccessException => "Verifique a ativação e se há outro coletor conectado.",
                InvalidDataException => "Confira o endereço seguro, o usuário, a senha e a configuração do dispositivo.",
                IOException or System.Security.Cryptography.CryptographicException => "Verifique o armazenamento local e as permissões.",
                InvalidOperationException => "Conexão encerrada. Verifique se outro coletor foi iniciado.",
                _ => "Não foi possível concluir a operação. Verifique as conexões e a configuração."
            };
        }
        finally
        {
            session = null;
            SetState(false, false);
            if (exitRequested) Close();
        }
    }

    void Save(Settings value)
    {
        vault.Save(value);
        settings = value;
    }
}
