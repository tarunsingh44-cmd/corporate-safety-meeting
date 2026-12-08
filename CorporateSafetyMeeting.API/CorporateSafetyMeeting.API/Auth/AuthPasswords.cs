using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace CorporateSafetyMeeting.API.Auth;

public sealed class AuthPasswords
{
    private readonly PasswordHasher<AppAccount> hasher = new(Options.Create(new PasswordHasherOptions { IterationCount = 210_000 }));
    private readonly AppAccount dummy = new();
    private readonly string dummyHash;
    public AuthPasswords() => dummyHash = hasher.HashPassword(dummy, Guid.NewGuid().ToString());
    public string Hash(AppAccount account, string password) => hasher.HashPassword(account, password);
    public PasswordVerificationResult Verify(AppAccount? account, string password) =>
        hasher.VerifyHashedPassword(account ?? dummy, account?.PasswordHash ?? dummyHash, password);
}
