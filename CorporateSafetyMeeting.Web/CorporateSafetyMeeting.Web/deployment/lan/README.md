# SafetyMeet on the local network

Prepared 27 November 2026 for this development computer.

App address: **https://192.168.1.85:8443/CorporateSafetyMeeting.Web/**

The HTTPS web server binds to the Ethernet address only. API ports 7003/5139 stay on loopback, and database access is unchanged. API calls and meeting/guest/facility-chat WebSockets pass through the existing Angular proxy. The API permits the precise LAN origin and generates new guest/email links with the LAN app address. Email remains in local Pickup mode.

This is local development hosting. The computer must stay powered on, awake and connected. It is not configured to start automatically after Windows restarts, and no router port forwarding or public hosting is configured.

## Connect another Windows computer

1. Connect it to the same local network.
2. Copy **.local-tools/lan-host/SafetyMeet-Other-Computer.zip** from the host to that computer and extract it.
3. Double-click **Install certificate.cmd**. Accept Windows certificate installation for **SafetyMeet Local Network**. It installs the public server certificate in the current user's trusted-root store; it contains no private key and is not a certificate authority.
4. Fully close and reopen Chrome or Edge. Open **Open SafetyMeet.url**, or the HTTPS address above.
5. Sign in with an existing application account. Use different accounts on the two computers when testing a meeting.

Only share that ZIP or the **Share-with-other-computer** folder. The parent **lan-host** folder also contains the server's private key and must stay on the host. The package checks the certificate against the thumbprint printed in START-HERE.txt. Transfer it directly from this host.

The browser must trust the HTTPS certificate before camera/microphone testing. Do not work around errors with browser security flags. [Browser media access requires a secure context](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

## Start and stop

Double-click **Start SafetyMeet LAN.cmd** in this directory after a host restart. Wait for compilation to finish, then use the app address. It reuses the last built API.

To rebuild the API and restart using the current source, run from the web project:

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\deployment\lan\Start-Lan.ps1 -BuildApi

**Stop SafetyMeet LAN.cmd** stops only the LAN web server. The API remains on loopback for local development. Startup/restart disconnects active calls; avoid restarting during a meeting.

Logs and process metadata are in **.local-tools/lan-host/**. The API process record is also maintained in **.local-tools/dev-server/api-process.json**.

## Database connection

The API no longer reads a password from appsettings.json. It connects as the read/write-only login **safetymeet_app**, stored with the owner connection in .NET user-secrets for this Windows user (%APPDATA%MicrosoftUserSecretscorporate-safety-meeting-apisecrets.json). On a new machine, or after changing the PostgreSQL owner password, run from the web project:

    node scripts/setup-db-role.mjs            # add --rotate for a new app password

Schema updates (npm run db:update) and the contract tests use the owner connection from the same file.

After updating the code, run `npm run db:update` before `Start-Lan.ps1 -BuildApi`. The API refuses to start when the database is missing an update and names it in `.local-tools/lan-host/api-error.log`; `npm run db:status` lists what is recorded.

## Firewall

The host rule **SafetyMeet-LAN-HTTPS** permits inbound TCP 8443 only to 192.168.1.85, from the local subnet, on Private networks, for the installed Node executable. The setup does not disable Windows Firewall or change the network category. Windows administrator approval is required to create/remove this rule.

If the rule is absent, open PowerShell as Administrator and run the following from the web project:

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\deployment\lan\Enable-Firewall.ps1

To remove it later:

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\deployment\lan\Enable-Firewall.ps1 -Remove

## Test a call

1. Sign in as the organizer on one computer and an assigned participant on the other.
2. Use an online-enabled meeting, add both employees as participants and start the meeting.
3. Both users open its meeting room and join. Choose camera/microphone and grant the browser permissions.
4. Confirm sound and moving video in both directions; use headphones. Try mute, camera off/on, screen sharing, Chat and Leave.
5. End the meeting and confirm both devices release camera/microphone.

Host-only checks cannot establish connectivity from another computer. Guest Wi-Fi isolation, different VLANs, VPN routing or endpoint firewalls can prevent communication even when both computers use the same router. No public TURN relay has been provisioned; restricted networks may require one. Do not broadly open UDP ports or disable a firewall to troubleshoot.

## Troubleshooting and maintenance

- **Page times out:** verify the host is awake, the server is running and TCP 8443 is reachable. On the other Windows computer run the command below. Check the named firewall rule and network isolation.

      Test-NetConnection 192.168.1.85 -Port 8443

- **Certificate warning:** extract/install the supplied certificate for the same Windows user running Chrome/Edge, restart the browser, and use the exact IP address. Other operating systems need their own certificate-trust steps.
- **Page works but call does not:** check browser camera/microphone permission, participant assignment, meeting status and the browser's device selection. A second-device media test is still necessary.
- **IP address changes:** the current certificate, URL, allowed origin and firewall rule are bound to 192.168.1.85. Reserve this address in your router when convenient. Stop the LAN server before reviewing/replacing this configuration; Setup refuses to silently overwrite a different address.
- **Certificate expiry:** this server certificate lasts one year. Renew it and redistribute the new public certificate before expiry; remove the old trust entry using the command in its original START-HERE.txt.
- **Existing links:** links created before LAN setup may still contain localhost. Use the app to replace a guest invitation when a network-accessible link is needed.

Initial setup is **Setup-Lan.ps1**; it uses the existing OpenSSL installation from Git for Windows. The web server uses Angular's documented [HTTPS and host options](https://angular.dev/cli/serve). No application data reset or schema migration is needed.

## Verified on the host

API compilation passed with zero warnings/errors. The LAN address passed trusted HTTPS without certificate-error bypass, sign-in/out, authenticated Chat and meeting WebSocket handshakes, guest-route authentication and secure camera/microphone acquisition using synthetic test devices. Existing business counts were unchanged. The elevated firewall helper reported success. A second physical computer and real audio/video across the network have not yet been tested.
