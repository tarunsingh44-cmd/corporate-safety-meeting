param([Parameter(Mandatory=$true)][ValidatePattern('^[A-Fa-f0-9]{40}$')][string]$ExpectedThumbprint)
$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot 'SafetyMeet-LAN.cer'
$cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($file)
if ($cert.Thumbprint -ne $ExpectedThumbprint) { throw 'Certificate does not match the identifier supplied by the host.' }
if ($cert.HasPrivateKey -or $cert.Subject -ne 'CN=SafetyMeet Local Network' -or $cert.NotAfter -le (Get-Date)) { throw 'Unexpected or expired certificate.' }
Import-Certificate -FilePath $file -CertStoreLocation 'Cert:\CurrentUser\Root' | Out-Null
Write-Output 'SafetyMeet server certificate trusted for your Windows user. Restart Chrome/Edge before opening the link.'
