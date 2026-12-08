using Microsoft.Extensions.Caching.Memory;

namespace CorporateSafetyMeeting.API.Auth;

// Wrong passwords block the device (client IP) that sent them, not the account for everyone.
// A much higher account-wide limit (see AuthController) still stops guessing spread across many devices.
// State is in memory: this API runs as a single instance, and a restart simply clears pending blocks.
public sealed class SignInThrottle : IDisposable
{
    // Bounded so a flood of invented usernames cannot grow memory without limit.
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 100_000 });
    public void Dispose() => cache.Dispose();

    public const int DeviceAttempts = 5;
    public const int AccountAttempts = 50;
    public static readonly TimeSpan BlockPeriod = TimeSpan.FromMinutes(15);

    private static string Key(string normalizedUsername, string? ip) => $"signin-fail|{normalizedUsername}|{ip ?? "unknown"}";

    public bool IsBlocked(string normalizedUsername, string? ip) =>
        cache.TryGetValue<int>(Key(normalizedUsername, ip), out var failures) && failures >= DeviceAttempts;

    public void RecordFailure(string normalizedUsername, string? ip)
    {
        var key = Key(normalizedUsername, ip);
        var failures = cache.TryGetValue<int>(key, out var current) ? current + 1 : 1;
        // Each failure restarts the 15-minute window, so a blocked device stays blocked while it keeps guessing.
        cache.Set(key, failures, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = BlockPeriod, Size = 1 });
    }

    public void Clear(string normalizedUsername, string? ip) => cache.Remove(Key(normalizedUsername, ip));
}
