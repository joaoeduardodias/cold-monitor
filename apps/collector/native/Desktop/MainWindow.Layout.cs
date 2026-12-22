namespace Collector;

public sealed partial class MainWindow
{
    readonly Label hint = new() { AutoSize = true };
    static Color Surface => SystemInformation.HighContrast ? SystemColors.Window : Color.White;
    static Color Muted => SystemInformation.HighContrast ? SystemColors.WindowText : Color.FromArgb(81, 101, 129);
    static Color Soft => SystemInformation.HighContrast ? SystemColors.Window : Color.FromArgb(244, 248, 253);
    static Color Line => SystemInformation.HighContrast ? SystemColors.WindowText : Color.FromArgb(216, 225, 237);

    void BuildLayout()
    {
        BackColor = Surface;
        ForeColor = SystemInformation.HighContrast ? SystemColors.WindowText : Color.FromArgb(21, 41, 70);
        ClientSize = new Size(514, 600);
        MinimumSize = Size;
        AutoScaleMode = AutoScaleMode.Dpi;
        var body = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
        body.Controls.Add(Fields());
        var footer = Footer();
        footer.Dock = DockStyle.Bottom;
        var line = Divider();
        line.Dock = DockStyle.Bottom;
        Controls.AddRange([body, line, footer, Divider(), Header()]);
    }

    static Panel Divider() => new() { Dock = DockStyle.Top, Margin = Padding.Empty, Height = 1, BackColor = Line };

    static TableLayoutPanel Section(int columns) => new()
    {
        ColumnCount = columns, AutoSize = true, Dock = DockStyle.Top,
        Margin = Padding.Empty, Padding = new Padding(24, 16, 24, 16)
    };

    TableLayoutPanel Header()
    {
        var header = Section(3);
        header.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        header.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        header.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        using var stream = typeof(MainWindow).Assembly.GetManifestResourceStream("logo.png")
            ?? throw new InvalidOperationException("Missing collector logo");
        using var source = Image.FromStream(stream);
        var logo = new Bitmap(source, 96, 96);
        Disposed += (_, _) => logo.Dispose();
        var picture = new PictureBox { Image = logo, Size = new Size(44, 44), SizeMode = PictureBoxSizeMode.Zoom,
            Margin = new Padding(0, 0, 10, 0), Anchor = AnchorStyles.Left };
        header.Controls.Add(picture, 0, 0);
        header.SetRowSpan(picture, 2);
        header.Controls.Add(new Label { Text = "Cold Monitor", AutoSize = true,
            Font = new Font(Font.FontFamily, 15, FontStyle.Bold), Margin = Padding.Empty }, 1, 0);
        header.Controls.Add(new Label { Text = "Coletor de dados", AutoSize = true, ForeColor = Muted,
            Margin = Padding.Empty }, 1, 1);
        state.Padding = new Padding(23, 4, 10, 4);
        header.Controls.Add(state, 2, 0);
        header.SetRowSpan(state, 2);
        return header;
    }

    TableLayoutPanel Fields()
    {
        var fields = Section(2);
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        void Full(Control control, int row)
        {
            fields.Controls.Add(control, 0, row);
            fields.SetColumnSpan(control, 2);
        }
        Label Heading(string title) => new() { AutoSize = true, Text = title,
            Font = new Font(Font.FontFamily, 11, FontStyle.Bold), Margin = Padding.Empty };
        void Field(string label, TextBox input, string glyph, int row, int column = 0, bool half = false)
        {
            input.AccessibleName = label;
            var left = column == 1 ? 7 : 0;
            var right = half && column == 0 ? 7 : 0;
            var caption = new Label { AutoSize = true, Text = label, Margin = new Padding(left, 10, right, 4) };
            var frame = new InputFrame(input, glyph) { Dock = DockStyle.Top, Margin = new Padding(left, 0, right, 0) };
            fields.Controls.Add(caption, column, row);
            fields.Controls.Add(frame, column, row + 1);
            if (!half) fields.SetColumnSpan(frame, 2);
        }
        Full(Heading("Conexão com o Sitrad"), 0);
        Field("Endereço da API", url, "\uE774", 1);
        Field("Usuário", user, "\uE77B", 3, half: true);
        Field("Senha", password, "\uE72E", 3, 1, true);
        var divider = Divider();
        divider.Margin = new Padding(0, 17, 0, 15);
        Full(divider, 5);
        Full(Heading("Ativação do coletor"), 6);
        Field("Token de ativação", setup, "\uE8D7", 7);
        hint.ForeColor = Muted;
        hint.Margin = new Padding(0, 5, 0, 0);
        Full(hint, 9);
        status.Margin = new Padding(0, 10, 0, 0);
        status.Dock = DockStyle.Top;
        Full(status, 10);
        return fields;
    }

    TableLayoutPanel Footer()
    {
        var footer = Section(2);
        footer.BackColor = Soft;
        footer.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        footer.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        test.BackColor = Surface;
        test.Margin = new Padding(0, 0, 7, 0);
        toggle.Margin = new Padding(7, 0, 0, 0);
        footer.Controls.Add(test, 0, 0);
        footer.Controls.Add(toggle, 1, 0);
        return footer;
    }

    void UpdateAppearance(bool active, bool pending)
    {
        state.Text = pending ? "Aguarde…" : active ? "Envio ativo" : "Envio parado";
        toggle.Glyph = active ? "\uE71A" : "\uE768";
        if (SystemInformation.HighContrast) return;
        state.ForeColor = active ? Color.FromArgb(8, 115, 78) : Muted;
        state.BackColor = active ? Color.FromArgb(225, 248, 238) : Soft;
        toggle.ForeColor = Color.White;
        toggle.BackColor = active ? Color.FromArgb(182, 51, 67) : Color.FromArgb(26, 87, 200);
    }
}

internal sealed class StateBadge : Label
{
    protected override void OnPaintBackground(PaintEventArgs e)
    {
        if (Parent == null || SystemInformation.HighContrast)
        {
            base.OnPaintBackground(e);
            return;
        }
        var scale = DeviceDpi / 96f;
        var graphics = e.Graphics;
        graphics.Clear(Parent.BackColor);
        graphics.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        using var path = RoundedBorder.Create(Width - 2 * scale, Height - 2 * scale, scale);
        using var background = new SolidBrush(BackColor);
        using var dot = new SolidBrush(ForeColor);
        graphics.FillPath(background, path);
        graphics.FillEllipse(dot, 11 * scale, (Height - 7 * scale) / 2, 7 * scale, 7 * scale);
    }
}
