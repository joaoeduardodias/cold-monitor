using System.Drawing.Drawing2D;

namespace Collector;

internal sealed class ActionButton : Button
{
    public string Glyph { get; set; } = "";

    public ActionButton()
    {
        Dock = DockStyle.Top;
        Height = 44;
        FlatStyle = SystemInformation.HighContrast ? FlatStyle.System : FlatStyle.Flat;
        FlatAppearance.BorderSize = 0;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        if (SystemInformation.HighContrast || Parent == null)
        {
            base.OnPaint(e);
            return;
        }
        var scale = DeviceDpi / 96f;
        if (Width < 18 * scale || Height < 18 * scale) return;
        var graphics = e.Graphics;
        graphics.Clear(Parent.BackColor);
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using var path = RoundedBorder.Create(Width - 2 * scale, Height - 2 * scale, scale);
        var hover = ClientRectangle.Contains(PointToClient(MousePosition));
        var background = Enabled ? BackColor : Color.FromArgb(228, 234, 242);
        if (Enabled && hover)
        {
            var shade = Capture ? 0.86 : 0.95;
            background = Color.FromArgb((int)(background.R * shade), (int)(background.G * shade), (int)(background.B * shade));
        }
        using var fill = new SolidBrush(background);
        graphics.FillPath(fill, path);
        using var border = new Pen(BackColor == Color.White ? Color.FromArgb(184, 199, 218) : background, scale);
        graphics.DrawPath(border, path);
        var color = Enabled ? ForeColor : SystemColors.GrayText;
        var textWidth = TextRenderer.MeasureText(graphics, Text, Font).Width;
        var iconWidth = (int)(24 * scale);
        var left = (Width - textWidth - iconWidth) / 2;
        using var icon = new Font("Segoe MDL2 Assets", 11);
        const TextFormatFlags flags = TextFormatFlags.VerticalCenter | TextFormatFlags.HorizontalCenter;
        TextRenderer.DrawText(graphics, Glyph, icon, new Rectangle(left, 0, iconWidth, Height), color, flags);
        TextRenderer.DrawText(graphics, Text, Font, new Rectangle(left + iconWidth, 0, textWidth, Height), color, flags);
        if (Focused && ShowFocusCues)
            ControlPaint.DrawFocusRectangle(graphics, Rectangle.Inflate(ClientRectangle, -5, -5), color, background);
    }
}
