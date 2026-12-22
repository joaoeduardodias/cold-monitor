using System.Drawing.Drawing2D;

namespace Collector;

internal sealed class InputFrame : Panel
{
    readonly TextBox input;

    readonly string? glyph;

    public InputFrame(TextBox input, string? glyph = null)
    {
        this.input = input;
        this.glyph = glyph;
        DoubleBuffered = true;
        ResizeRedraw = true;
        TabStop = false;
        Padding = new Padding(glyph == null ? 12 : 38, 10, 12, 10);
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        input.BorderStyle = BorderStyle.None;
        input.Dock = DockStyle.Top;
        input.ForeColor = SystemInformation.HighContrast ? SystemColors.WindowText : Color.FromArgb(23, 38, 62);
        input.GotFocus += (_, _) => RefreshStyle();
        input.LostFocus += (_, _) => RefreshStyle();
        input.EnabledChanged += (_, _) => RefreshStyle();
        Controls.Add(input);
        RefreshStyle();
    }

    void RefreshStyle()
    {
        input.BackColor = SystemInformation.HighContrast ? SystemColors.Window :
            !input.Enabled ? Color.FromArgb(239, 243, 248) :
            input.Focused ? Color.White : Color.FromArgb(248, 250, 253);
        Invalidate();
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if (input.Enabled) input.Focus();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        var scale = DeviceDpi / 96f;
        var diameter = 16 * scale;
        var width = ClientSize.Width - 2 * scale;
        var height = ClientSize.Height - 2 * scale;
        if (width < diameter || height < diameter) return;

        using var path = RoundedBorder.Create(width, height, scale);
        var border = SystemInformation.HighContrast
            ? (input.Focused ? SystemColors.Highlight : SystemColors.WindowText)
            : (input.Focused ? Color.FromArgb(26, 87, 200) : Color.FromArgb(184, 199, 218));
        using var pen = new Pen(border, scale * (input.Focused ? 2 : 1));
        using var fill = new SolidBrush(input.BackColor);
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        e.Graphics.FillPath(fill, path);
        e.Graphics.DrawPath(pen, path);
        if (glyph == null) return;
        using var font = new Font("Segoe MDL2 Assets", 11);
        var bounds = new Rectangle(0, 0, Padding.Left, Height);
        TextRenderer.DrawText(e.Graphics, glyph, font, bounds,
            SystemInformation.HighContrast ? SystemColors.WindowText : Color.FromArgb(81, 101, 129),
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
    }
}

internal static class RoundedBorder
{
    public static GraphicsPath Create(float width, float height, float scale)
    {
        var diameter = 16 * scale;
        var path = new GraphicsPath();
        path.AddArc(scale, scale, diameter, diameter, 180, 90);
        path.AddArc(scale + width - diameter, scale, diameter, diameter, 270, 90);
        path.AddArc(scale + width - diameter, scale + height - diameter, diameter, diameter, 0, 90);
        path.AddArc(scale, scale + height - diameter, diameter, diameter, 90, 90);
        path.CloseFigure();

        return path;
    }
}
