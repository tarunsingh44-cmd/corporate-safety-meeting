# Local TURN verification fixture

This small Go wrapper runs the pinned [Pion TURN v5.1.3 library](https://github.com/pion/turn/tree/v5.1.3).
It is a test tool, separate from the Angular application and .NET API. It is not the internet deployment.

All listeners, relay addresses and permissions are restricted to 127.0.0.1. An unpredictable shared
secret is supplied only through the test process environment. The fixture accepts the API's expiring
`timestamp:employeeId` HMAC credentials and rejects expired or malformed identities. It offers UDP and
TCP listeners on an ephemeral port. Closing its parent stdin stops it. The runner also cleans up after
errors. No firewall rules, system services, Docker or WSL installation are needed.

Chrome normally omits the loopback interface from WebRTC's network list. Only the isolated relay-test
profiles receive Chromium's `--allow-loopback-in-peer-connection` switch so they can reach this local
fixture. Normal app browsers and the direct-media test are unchanged. The switch is defined in
[Chromium's source](https://chromium.googlesource.com/chromium/src.git/+/lkgr/content/public/common/content_switches.cc).

From the Web project:

```powershell
npm.cmd run setup:turn
npm.cmd start
# In another terminal:
npm.cmd run test:turn
npm.cmd run test:turn:tcp
```

Setup downloads the pinned official Windows Go archive into `.local-tools/turn`, verifies its
SHA-256 before extraction, then downloads modules using Go's checksum database and the checked-in
`go.sum`. It does not change PATH or install Go globally. For another platform, install Go 1.24 or later
and set `CSM_GO_BIN` if necessary. Application npm dependencies are unchanged.

The ignored `.local-tools` directory is separate from Angular's cache so builds do not remove the
toolchain. Browser evidence stays under `.angular/cache`.

Both browser tests create disposable PostgreSQL databases and use three independent Chrome profiles
with synthetic devices. They force `iceTransportPolicy=relay`, assert the selected local and remote
candidates are relays, and check `relayProtocol` for the requested UDP/TCP transport. They also verify
actual audio energy and decoded video frames, wrong/expired credential rejection, ICE restart,
leave/rejoin and final cleanup. Evidence contains counters and route types, not credentials or SDP.

This proves local TURN transport compatibility. It does not prove public DNS, firewall/NAT forwarding,
TLS certificates, remote hardware or connectivity across an actual corporate/mobile network. The
production coturn configuration is in `deployment/coturn`.

Pion is MIT-licensed; its license and source are available in the downloaded Go module cache and
[upstream repository](https://github.com/pion/turn/tree/v5.1.3/LICENSES). The Go archive includes Go's license.
