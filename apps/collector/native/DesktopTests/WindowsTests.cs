using Collector;
using Xunit;

public class WindowsTests
{
    [Fact]
    public void ProtectsCredentialsAndRejectsCorruptFiles()
    {
        var root = Directory.CreateTempSubdirectory();
        try
        {
            var vault = new Vault(root.FullName);
            var settings = new Settings("https://localhost", "user", "sample-password", "once");
            vault.Save(settings);
            Assert.Equal(settings, vault.Load());
            var file = Assert.Single(root.GetFiles());
            Assert.DoesNotContain("sample-password", File.ReadAllText(file.FullName));
            File.WriteAllText(file.FullName, "broken");
            Assert.Throws<System.Security.Cryptography.CryptographicException>(() => vault.Load());
        }
        finally { root.Delete(true); }
    }

    [Fact]
    public void StartsStoppedAndHidesSavedPasswords()
    {
        Exception? error = null;
        var thread = new Thread(() =>
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                var vault = new Vault(root.FullName);
                vault.Save(new("https://localhost", "user", "sample-password", "once"));
                using var window = new MainWindow(vault);
                Assert.Equal("Iniciar envio", window.Controls.Find("toggle", true).Single().Text);
                var input = Assert.IsType<TextBox>(window.Controls.Find("password", true).Single());
                Assert.True(input.UseSystemPasswordChar);
                Assert.Empty(input.Text);
                Assert.Empty(window.Controls.Find("setup", true).Single().Text);
            }
            catch (Exception e) { error = e; }
            finally { root.Delete(true); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        Assert.Null(error);
    }
}
