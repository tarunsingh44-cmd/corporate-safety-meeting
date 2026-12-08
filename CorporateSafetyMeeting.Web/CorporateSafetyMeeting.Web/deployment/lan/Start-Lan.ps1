param([switch]$BuildApi)
$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$private = Join-Path $workspace '.local-tools/lan-host'
$config = Get-Content -LiteralPath (Join-Path $private 'config.json') -Raw | ConvertFrom-Json
if (-not (Get-NetIPAddress -AddressFamily IPv4 -IPAddress $config.Address -ErrorAction SilentlyContinue)) { throw 'The configured network address is no longer assigned to this computer. Review LAN setup.' }
$metadataPath = Join-Path $workspace '.local-tools/dev-server/api-process.json'
$previous = Get-Content -LiteralPath $metadataPath -Raw | ConvertFrom-Json
$apiRoot = (Resolve-Path (Join-Path $workspace '../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API')).Path
$assembly = $previous.Assembly
# Stop the running API before building: Windows will not overwrite the DLL while it is loaded.
# A recorded PID that now belongs to an unrelated program (after a reboot) is treated as stale, not stopped.
$oldApi = Get-CimInstance Win32_Process -Filter "ProcessId = $($previous.Pid)"
if ($oldApi -and $oldApi.Name -eq 'dotnet.exe' -and $oldApi.CommandLine.Contains($previous.Assembly)) {
    Stop-Process -Id $previous.Pid
    Wait-Process -Id $previous.Pid -Timeout 15 -ErrorAction SilentlyContinue
}
if ($BuildApi) {
    & dotnet build (Join-Path $apiRoot 'CorporateSafetyMeeting.API.csproj') --artifacts-path (Join-Path $private 'api') --nologo *> (Join-Path $private 'api-build.log')
    if ($LASTEXITCODE -ne 0) { throw 'API build failed. See .local-tools/lan-host/api-build.log.' }
    $assembly = Join-Path $private 'api/bin/CorporateSafetyMeeting.API/debug/CorporateSafetyMeeting.API.dll'
}
if (-not (Test-Path -LiteralPath $assembly)) { throw 'API assembly missing. Run with -BuildApi.' }
$webMetadata = Join-Path $private 'web-process.json'
if (Test-Path -LiteralPath $webMetadata) {
    $old = Get-Content -LiteralPath $webMetadata -Raw | ConvertFrom-Json
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($old.Pid)"
    # Only stop it if it is really our LAN web server; a reused PID after a reboot is just stale.
    if ($process -and $process.Name -eq 'node.exe' -and $process.CommandLine.Contains((Join-Path $private 'server-cert.pem'))) {
        Stop-Process -Id $old.Pid
        Wait-Process -Id $old.Pid -Timeout 15 -ErrorAction SilentlyContinue
    }
}
foreach ($port in @(7003,5139,$config.Port)) { if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is already in use." } }
$variables = @('ASPNETCORE_ENVIRONMENT','DOTNET_ENVIRONMENT','ASPNETCORE_URLS','Email__Mode','Email__AppUrl','Room__AllowedOrigins__0','Room__AllowedOrigins__1','Room__AllowedOrigins__2','NG_CLI_ANALYTICS','CI')
$saved = @{}
foreach ($name in $variables) { $saved[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }
try {
    $env:ASPNETCORE_ENVIRONMENT='Development'; $env:DOTNET_ENVIRONMENT='Development'
    $env:ASPNETCORE_URLS='https://localhost:7003;http://localhost:5139'
    $env:Email__Mode='Pickup'; $env:Email__AppUrl=$config.Url
    $env:Room__AllowedOrigins__0='http://localhost:4200'; $env:Room__AllowedOrigins__1='https://localhost:4200'
    $env:Room__AllowedOrigins__2="https://$($config.Address):$($config.Port)"
    $api = Start-Process -FilePath 'dotnet' -ArgumentList ('"'+$assembly+'"') -WorkingDirectory $apiRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $private 'api.log') -RedirectStandardError (Join-Path $private 'api-error.log') -PassThru
    @{Port=7003;Pid=$api.Id;Purpose='Local network HTTPS with reviewed Chat retention';ContentRoot=$apiRoot;Assembly=$assembly} | ConvertTo-Json | Set-Content -LiteralPath $metadataPath -Encoding UTF8
    $env:NG_CLI_ANALYTICS='false'; $env:CI='true'
    & node (Join-Path $PSScriptRoot 'start-web.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'Could not start the LAN web server.' }
    Write-Output "Started API PID $($api.Id)."
    Write-Output "App: $($config.Url)"
    Write-Output 'Initial compilation may take a minute. The host firewall rule and client certificate trust are required.'
} finally { foreach ($name in $variables) { [Environment]::SetEnvironmentVariable($name,$saved[$name],'Process') } }
