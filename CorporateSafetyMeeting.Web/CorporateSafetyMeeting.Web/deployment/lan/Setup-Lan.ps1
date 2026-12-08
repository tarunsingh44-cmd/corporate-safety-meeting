param([string]$Address = '192.168.1.85', [int]$Port = 8443)
$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$private = Join-Path $workspace '.local-tools/lan-host'
$share = Join-Path $private 'Share-with-other-computer'
if (-not (Get-NetIPAddress -AddressFamily IPv4 -IPAddress $Address -ErrorAction SilentlyContinue)) { throw 'Choose an IPv4 address assigned to this computer.' }
if ($Port -lt 1024 -or $Port -gt 65535) { throw 'Choose a port between 1024 and 65535.' }
$openssl = @('C:/Program Files/Git/usr/bin/openssl.exe','C:/Program Files/Git/mingw64/bin/openssl.exe') | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $openssl) { throw 'OpenSSL from Git for Windows is required for this setup.' }
New-Item -ItemType Directory -Path $share -Force | Out-Null
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls.exe $private /inheritance:r /grant:r "${identity}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not protect the private server directory.' }
$configFile = Join-Path $private 'config.json'
if (Test-Path -LiteralPath $configFile) {
    $existing = Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json
    if ($existing.Address -ne $Address -or $existing.Port -ne $Port) { throw 'An existing LAN configuration uses another address/port. Stop it and review certificate replacement before changing it.' }
}
$certificate = Join-Path $private 'server-cert.pem'
$key = Join-Path $private 'server-key.pem'
if (-not (Test-Path -LiteralPath $certificate)) {
    $arguments = @('req','-x509','-newkey','rsa:2048','-sha256','-nodes','-days','365','-subj','"/CN=SafetyMeet Local Network"','-addext',"subjectAltName=IP:$Address",'-addext','basicConstraints=critical,CA:FALSE','-addext','keyUsage=critical,digitalSignature,keyEncipherment','-addext','extendedKeyUsage=serverAuth','-keyout',('"'+$key+'"'),'-out',('"'+$certificate+'"'))
    $generation = Start-Process -FilePath $openssl -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru -RedirectStandardError (Join-Path $private 'certificate-generation.log')
    if ($generation.ExitCode -ne 0) { throw 'Certificate generation failed.' }
}
& $openssl x509 -in $certificate -checkend 86400 -noout | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'The LAN certificate needs renewal.' }
$publicCertificate = Join-Path $share 'SafetyMeet-LAN.cer'
& $openssl x509 -in $certificate -outform DER -out $publicCertificate
if ($LASTEXITCODE -ne 0) { throw 'Certificate export failed.' }
$cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($publicCertificate)
$url = "https://${Address}:$Port/CorporateSafetyMeeting.Web/"
@{Address=$Address;Port=$Port;Url=$url;Thumbprint=$cert.Thumbprint;Expires=$cert.NotAfter.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $configFile -Encoding UTF8
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Trust-ThisDevice.ps1') -Destination $share -Force
@"
@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Trust-ThisDevice.ps1" -ExpectedThumbprint $($cert.Thumbprint)
pause
"@ | Set-Content -LiteralPath (Join-Path $share 'Install certificate.cmd') -Encoding ASCII
@"
[InternetShortcut]
URL=$url
"@ | Set-Content -LiteralPath (Join-Path $share 'Open SafetyMeet.url') -Encoding ASCII
@"
SafetyMeet local-network access

1. Connect this computer to the same local network as the host.
2. Copy this complete folder to your computer. It contains only the public
   server certificate and instructions; no server private key or passwords.
3. Double-click Install certificate.cmd, or in PowerShell opened in this folder run:
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Trust-ThisDevice.ps1 -ExpectedThumbprint $($cert.Thumbprint)
   Accept the Windows certificate prompt for SafetyMeet Local Network.
4. Fully restart Chrome or Edge and open:
   $url
5. Use your existing application login. Allow camera/microphone when joining
   a meeting. Use separate accounts on the two computers and headphones.

Certificate SHA-1 identifier: $($cert.Thumbprint)
Certificate expires: $($cert.NotAfter.ToString('yyyy-MM-dd'))
This trusts only this self-signed server certificate in your Windows user
account. It is not a certificate-authority certificate. It does not install
a private key. Do not bypass browser certificate errors.

The host must remain powered on, awake, connected, and running the app.
No public internet hosting is configured. If the host IP changes, the link,
certificate, origin settings and firewall rule need to be updated.

To remove trust later, run in PowerShell:
Remove-Item -LiteralPath 'Cert:\CurrentUser\Root\$($cert.Thumbprint)'
"@ | Set-Content -LiteralPath (Join-Path $share 'START-HERE.txt') -Encoding UTF8
Compress-Archive -LiteralPath @($publicCertificate,(Join-Path $share 'Trust-ThisDevice.ps1'),(Join-Path $share 'Install certificate.cmd'),(Join-Path $share 'Open SafetyMeet.url'),(Join-Path $share 'START-HERE.txt')) -DestinationPath (Join-Path $private 'SafetyMeet-Other-Computer.zip') -Force
Write-Output "Prepared $url"
Write-Output "Share only this folder: $share"
Write-Output "Certificate identifier: $($cert.Thumbprint)"
