using System.Security.Cryptography;
using System.Text;

namespace CorporateSafetyMeeting.API.Auth;

// The key is never returned by an HTTP endpoint or logged. Production requires explicit provisioning.
public sealed class SetupKey(IConfiguration configuration, IWebHostEnvironment environment)
{
    private readonly string path = Path.Combine(environment.ContentRootPath, ".local", "setup.key");
    private string? value;

    public void Initialize()
    {
        value = configuration["Authentication:SetupKey"];
        if (string.IsNullOrWhiteSpace(value) && environment.IsDevelopment())
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            try
            {
                using var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                var bytes = Encoding.UTF8.GetBytes(Convert.ToHexString(RandomNumberGenerator.GetBytes(32)));
                file.Write(bytes);
            }
            catch (IOException) when (File.Exists(path)) { }
            value = File.ReadAllText(path).Trim();
        }
        if (value?.Length < 32) throw new InvalidOperationException("Authentication setup keys must contain at least 32 characters.");
    }

    public bool Available => !string.IsNullOrWhiteSpace(value);
    public bool Matches(string candidate) => Available && CryptographicOperations.FixedTimeEquals(
        SHA256.HashData(Encoding.UTF8.GetBytes(value!)), SHA256.HashData(Encoding.UTF8.GetBytes(candidate)));

    public void Complete()
    {
        value = null;
        if (environment.IsDevelopment() && File.Exists(path)) File.Delete(path);
    }
}
