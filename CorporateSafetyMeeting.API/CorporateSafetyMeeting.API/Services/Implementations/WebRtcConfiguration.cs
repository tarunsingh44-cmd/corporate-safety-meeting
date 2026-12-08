using System.Security.Cryptography;
using System.Text;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed record IceServer(string[] Urls, string? Username = null, string? Credential = null);
public sealed record MediaIceConfiguration(List<IceServer> IceServers, string IceTransportPolicy, DateTime? ExpiresAt);

// Credentials use coturn's TURN REST shared-secret scheme. The secret never leaves the API.
public sealed class WebRtcConfiguration(IConfiguration configuration)
{
    public int Capacity { get; } = Math.Clamp(configuration.GetValue("WebRtc:MaxPeers", 4), 2, 6);

    public MediaIceConfiguration Create(int employeeId)
    {
        var stun = configuration.GetSection("WebRtc:StunUrls").Get<string[]>() ?? [];
        var turn = configuration.GetSection("WebRtc:TurnUrls").Get<string[]>() ?? [];
        var secret = configuration["WebRtc:TurnSharedSecret"];
        var policy = configuration["WebRtc:IceTransportPolicy"] ?? "all";
        if (policy is not ("all" or "relay") || stun.Length > 8 || turn.Length > 8 ||
            stun.Any(x => !ValidUrl(x, false)) || turn.Any(x => !ValidUrl(x, true)) ||
            (turn.Length > 0 && string.IsNullOrWhiteSpace(secret)) || (policy == "relay" && turn.Length == 0))
            throw new Common.RequestValidationException("Media server configuration is incomplete. Ask the administrator to check WebRtc settings.");
        var servers = new List<IceServer>();
        if (stun.Length > 0) servers.Add(new(stun));
        DateTime? expiresAt = null;
        if (turn.Length > 0)
        {
            var expiry = DateTimeOffset.UtcNow.AddHours(12);
            expiresAt = expiry.UtcDateTime;
            var username = $"{expiry.ToUnixTimeSeconds()}:{employeeId}";
            var credential = Convert.ToBase64String(HMACSHA1.HashData(Encoding.UTF8.GetBytes(secret!), Encoding.UTF8.GetBytes(username)));
            servers.Add(new(turn, username, credential));
        }
        return new(servers, policy, expiresAt);
    }
    private static bool ValidUrl(string value, bool turn) => !string.IsNullOrWhiteSpace(value) && value.Length <= 512 &&
        !value.Any(char.IsWhiteSpace) && !value.Contains('@') &&
        System.Text.RegularExpressions.Regex.IsMatch(value, turn ? @"^turns?:[^/?#]+(\?transport=(udp|tcp))?$" : @"^stuns?:[^/?#]+$");
}
