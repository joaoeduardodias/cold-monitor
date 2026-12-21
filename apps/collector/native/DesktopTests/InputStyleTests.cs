using Collector;
using Xunit;

public class InputStyleTests
{
    [Fact]
    public void ShowsFocusOnPaddedFieldsAndPreservesKeyboardOrderAndMasking()
    {
        Exception? error = null;
        var thread = new Thread(() =>
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                var vault = new Vault(root.FullName);
                vault.Save(new("https://localhost", "operator", ""));
                using var window = new MainWindow(vault);
                window.Show();
                var fields = Inputs(window).ToArray();
                Assert.Equal(4, fields.Length);
                Assert.True(fields[0].Focus());
                foreach (var field in fields)
                {
                    Assert.True(field.Focused);
                    Assert.False(string.IsNullOrWhiteSpace(field.AccessibleName));
                    Assert.Equal(field.Name is "password" or "setup", field.UseSystemPasswordChar);
                    var frame = field.Parent!;
                    Assert.True(field.Left >= 8 && field.Top >= 6);
                    Assert.True(frame.ClientSize.Width - field.Right >= 8);
                    var focused = BorderColor(frame);
                    Assert.True(window.SelectNextControl(field, true, true, true, false));
                    var idle = BorderColor(frame);
                    Assert.NotEqual(focused, idle);
                    Assert.True(focused.B > focused.R);
                }
                Assert.DoesNotContain(window.Controls.OfType<ScrollableControl>(), panel => panel.VerticalScroll.Visible);
            }
            catch (Exception e) { error = e; }
            finally { root.Delete(true); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        if (error != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(error).Throw();
    }

    static IEnumerable<TextBox> Inputs(Control control) =>
        control is TextBox input ? [input] : control.Controls.Cast<Control>().SelectMany(Inputs);

    static Color BorderColor(Control frame)
    {
        using var bitmap = new Bitmap(frame.Width, frame.Height);
        frame.DrawToBitmap(bitmap, frame.ClientRectangle);
        return bitmap.GetPixel(1, frame.Height / 2);
    }
}
