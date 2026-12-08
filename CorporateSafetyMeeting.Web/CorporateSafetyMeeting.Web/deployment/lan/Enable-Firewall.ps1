param([string]$Address = '192.168.1.85', [int]$Port = 8443, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$resultPath = Join-Path $PSScriptRoot '../../.local-tools/lan-host/firewall-result.json'
trap { @{Success=$false;Message=$_.Exception.Message} | ConvertTo-Json | Set-Content -LiteralPath $resultPath -Encoding UTF8; exit 1 }
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Windows requires administrator rights for this firewall rule. Run this script from an elevated PowerShell window.' }
$ruleName = 'SafetyMeet-LAN-HTTPS'
if ($Remove) { Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule; Write-Output 'SafetyMeet LAN firewall rule removed.'; exit }
$interface = Get-NetIPAddress -AddressFamily IPv4 -IPAddress $Address -ErrorAction Stop
$profile = Get-NetConnectionProfile -InterfaceIndex $interface.InterfaceIndex
if ($profile.NetworkCategory -ne 'Private') { throw 'The selected adapter must already be a trusted Private network. This script will not change the network category.' }
if ($Port -lt 1024 -or $Port -gt 65535) { throw 'Invalid port.' }
$nodePath = (Get-Command node.exe -ErrorAction Stop).Source
Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -Name $ruleName -DisplayName 'SafetyMeet - local network HTTPS' -Direction Inbound -Action Allow -Protocol TCP -LocalAddress $Address -LocalPort $Port -RemoteAddress LocalSubnet -Profile Private -Program $nodePath -EdgeTraversalPolicy Block | Out-Null
@{Success=$true;Rule=$ruleName;Address=$Address;Port=$Port} | ConvertTo-Json | Set-Content -LiteralPath $resultPath -Encoding UTF8
Write-Output "Allowed TCP $Port to $Address from the local subnet on Private networks for Node only."
