# Deploy a TURN relay for Corporate Safety Meeting

The app already generates temporary TURN credentials and supports UDP, TCP and TLS relay URLs.
This folder prepares a coturn service for a Linux server with a reachable public IPv4 address.
The local Pion test fixture under `tools/turn-test` is separate and must stay on loopback.

## 1. Information needed

Have a Linux host, a DNS name such as `turn.your-domain.com`, its public IPv4 address, the IPv4 address
on the server's network interface, and the HTTPS origin of your app. If the public address is directly
on the interface, both addresses are the same. Behind a cloud/router NAT, they differ.

Point the TURN DNS A record to that public address. Obtain a trusted certificate for the TURN hostname.
The example addresses below are documentation placeholders and do not provide a working server.

## 2. Generate matching private configuration

From the Web project directory, substitute your real values:

```powershell
npm.cmd run configure:turn -- --host turn.your-domain.com --public-ip 203.0.113.10 --private-ip 10.0.0.10 --app-origin https://meet.your-domain.com
```

This creates `deployment/coturn/.local/` containing `compose.yaml`, `turnserver.conf`, `api-turn.env`
and a `tls/` directory. A new 32-byte shared secret is generated and written to both private config
files. It is never printed. The directory is ignored by Git. Existing output is never overwritten;
use `--output <new-directory>` for a deliberate new setup. Keep custom output directories private too.

Copy the generated directory securely to your Linux TURN host. Put the full certificate chain in
`tls/fullchain.pem` and its matching private key in `tls/privkey.pem`. Keep the private key and generated
configuration out of the frontend, source control and chat. The API setup key is unrelated to TURN.

## 3. Start coturn on the Linux host

The official image runs as UID/GID 65534. From the generated directory, make the TURN config and TLS
files readable by that account while keeping them private, then start the service:

```bash
sudo chown 65534:65534 turnserver.conf
sudo chmod 600 turnserver.conf
sudo chown -R 65534:65534 tls
sudo chmod 700 tls
sudo chmod 600 tls/fullchain.pem tls/privkey.pem
docker compose config --quiet
docker compose up -d
docker compose logs --tail=50 turn
```

Run these commands only in the generated directory you copied. The Compose file uses the official
`coturn/coturn:4.18.0-r0` image and Linux host networking. It has no automatic startup dependency on
the development app. Docker Desktop/Windows host networking is not the supported deployment here.
See [coturn's official image documentation](https://github.com/coturn/coturn/tree/master/docker/coturn).

Allow these ports in the host firewall and cloud security group/router:

| Port | Transport | Purpose |
| --- | --- | --- |
| 3478 | UDP and TCP | STUN and TURN client connections |
| 5349 | TCP | TURN over TLS |
| 49160–49200 | UDP | Allocated relay media sockets |

If the host is behind NAT, forward those ports without changing their numbers. The generated
`external-ip` mapping advertises the public address. DTLS and RFC 6062 TCP relay allocations are disabled;
browser-to-TURN TCP connections still carry UDP media allocations. Private, loopback and multicast peer
destinations are blocked in this internet configuration. Keep the standard WebRTC port range unless
you change both the server and firewall together. See [coturn configuration reference](https://github.com/coturn/coturn/blob/master/examples/etc/turnserver.conf).

After renewing TLS files, restart the TURN container so it reloads them. Some restricted networks only
allow TLS on port 443; supporting that requires a dedicated TURN IP/listener or an appropriate TCP
routing design. An ordinary HTTP reverse proxy cannot proxy TURN UDP traffic.

## 4. Load the API configuration

Transfer `api-turn.env` securely to the API host and load it into that API service's environment
(for example a systemd `EnvironmentFile`). A `.env` file is not loaded automatically by ASP.NET.
Restart the API after setting the variables. For a local PowerShell launch, load the file as data:

```powershell
$turnSettings = 'D:\private-config\api-turn.env'
Get-Content -LiteralPath $turnSettings | ForEach-Object {
  if ($_ -match '^(WebRtc__[A-Za-z0-9_]+|Room__AllowedOrigins__0)=(.*)$') {
    [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process')
  }
}
dotnet run --project "../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API/CorporateSafetyMeeting.API.csproj" --launch-profile https
```

Use the real file location. This changes only the current shell and its child API process; it does not
persist secrets machine-wide. Never use `Invoke-Expression` on configuration files. Configure your
production API service separately rather than using a development launch profile for public hosting.

Serve Angular, `/api`, `/callHub` and `/guestHub` behind the same HTTPS origin, forwarding WebSocket upgrades and
allowing SignalR's long-poll requests. The app already uses relative API/hub URLs. The generated
`Room__AllowedOrigins__0` must match that browser origin. Keep the existing database and authentication
configuration; the TURN environment file does not contain or replace it. Do not expose the development
server or its localhost certificate as the production app.

## 5. Prove the deployed relay works

1. Temporarily set `WebRtc__IceTransportPolicy=relay` on the API and restart it.
2. Use separate employee accounts on two physical devices and separate networks, such as Wi-Fi and
   a phone hotspot. Join an active online meeting and connect camera/microphone on both.
3. Confirm audible sound and moving remote video in both directions. Check mute, camera off/on,
   leave/rejoin and host completion. Use headphones when devices are nearby.
4. Inspect `chrome://webrtc-internals` while the call is open. The selected candidate pair must use
   relay candidates and its incoming/outgoing media counters must increase. Merely gathering a relay
   candidate is not proof that the call selected it.
5. Test each API TURN URL separately to verify UDP, TCP and TLS; restart/rejoin between configurations.
   With a browser connected through TURN/TCP, the relay candidate's media protocol may still say UDP.
   Check `relayProtocol` for the transport between the browser and TURN server.
6. Restore all desired URLs and policy `all` when direct routes are preferred. Leave `relay` if your
   deployment intentionally requires relay-only media.

The selected path is reported by [selectedCandidatePairId](https://developer.mozilla.org/en-US/docs/Web/API/RTCTransportStats/selectedCandidatePairId);
the server transport is [relayProtocol](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidateStats/relayProtocol).
Local automated verification is available with `npm.cmd run test:turn` and `npm.cmd run test:turn:tcp`.
It cannot substitute for the physical/network checks above.

## 6. Common failures

| Symptom | Check |
| --- | --- |
| No relay candidate | DNS, listener reachability, API/coturn shared-secret match and system clock |
| Relay candidates exist but call fails | Advertised public address, NAT port mapping and UDP relay port range |
| UDP fails but TCP works | Network filtering; keep TCP/TLS alternatives configured |
| `turns:` fails | Hostname/certificate match, full chain, key permissions and TLS listener |
| Hub returns 403 | Browser origin versus `Room:AllowedOrigins`, cookie session and meeting access |
| Local tests pass, remote call fails | Public infrastructure is different from the loopback test fixture |

No public server or certificate is created by the generator. Supply a host/domain and deploy this
configuration before describing cross-network calling as verified.
