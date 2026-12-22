using Collector;
using Xunit;

public class CollectorLayoutTests
{
    [Fact]
    public void GroupsCredentialsAndKeepsStoppedStateVisibleAfterValidationErrors()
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
                Control Find(string name) => window.Controls.Find(name, true).Single();
                var user = Find("user");
                var password = Find("password");
                Assert.Equal(user.PointToScreen(Point.Empty).Y, password.PointToScreen(Point.Empty).Y);
                Assert.True(user.PointToScreen(new Point(user.Width, 0)).X < password.PointToScreen(Point.Empty).X);
                Assert.True(Find("setup").Width > user.Width);
                Assert.Equal("Envio parado", Find("state").Text);
                var start = Assert.IsAssignableFrom<Button>(Find("toggle"));
                start.PerformClick();
                Assert.Contains("Confira o endereço", Find("status").Text);
                Assert.Equal("Envio parado", Find("state").Text);
                Assert.True(start.Enabled);
                var client = window.RectangleToScreen(window.ClientRectangle);
                foreach (var control in new[] { start, Find("status"), Find("state") })
                    Assert.True(client.Contains(control.RectangleToScreen(control.ClientRectangle)));
                Assert.DoesNotContain(window.Controls.OfType<ScrollableControl>(),
                    panel => panel.HorizontalScroll.Visible || panel.VerticalScroll.Visible);
            }
            catch (Exception e) { error = e; }
            finally { root.Delete(true); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        if (error != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(error).Throw();
    }
}
