$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$private = Join-Path $workspace '.local-tools/lan-host'
$file = Join-Path $private 'web-process.json'
if (Test-Path -LiteralPath $file) {
    $record = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($record.Pid)"
    if ($process) {
        if ($process.Name -ne 'node.exe' -or -not $process.CommandLine.Contains((Join-Path $private 'server-cert.pem'))) { throw 'Recorded PID does not match the LAN server.' }
        Stop-Process -Id $record.Pid
    }
}
Write-Output 'LAN web server stopped. The loopback API remains available for local development.'
