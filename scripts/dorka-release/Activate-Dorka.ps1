[CmdletBinding()]
param([string]$PythonPath='C:\Python312\python.exe',
      [string]$DataRoot=(Join-Path $env:LOCALAPPDATA 'CoworkDesktop\data'))
$ErrorActionPreference='Stop'
$packageRoot=$PSScriptRoot
if (-not (Test-Path -LiteralPath $PythonPath)) { $PythonPath=(Get-Command python -ErrorAction Stop).Source }
& $PythonPath -c 'import sys,fastapi,uvicorn,PIL,pypdf,google.auth,requests; assert sys.version_info >= (3,12)'
if ($LASTEXITCODE -ne 0) { throw 'Install Python 3.12+ and host/requirements.txt before activation.' }
& $PythonPath (Join-Path $packageRoot 'release_tools.py') verify $packageRoot
if ($LASTEXITCODE -ne 0) { throw 'Release verification failed.' }
$release=Get-Content -LiteralPath (Join-Path $packageRoot 'release.json') -Raw | ConvertFrom-Json
$tailscale=(Get-Command tailscale -ErrorAction SilentlyContinue).Source
if (-not $tailscale) { $tailscale='C:\Program Files\Tailscale\tailscale.exe' }
if (-not (Test-Path -LiteralPath $tailscale)) { throw 'Tailscale is required for this managed private deployment.' }
$self=(& $tailscale status --json | ConvertFrom-Json)
if ($LASTEXITCODE -ne 0 -or $self.BackendState -ne 'Running') { throw 'Sign in to Tailscale before activation.' }
$dns=$self.Self.DNSName.TrimEnd('.')
$origin='https://' + $dns + ':9449'
$serve=(& $tailscale serve status --json | ConvertFrom-Json)
if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect existing private routes.' }
$endpoint=$dns + ':9449'
$route=$null
if ($serve.Web) { $route=$serve.Web.PSObject.Properties[$endpoint] }
if ($route -and $route.Value.Handlers.'/'.Proxy -ne 'http://127.0.0.1:14630') { throw 'Port 9449 belongs to another service.' }
$registry=Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'TailnetApps\dorka'
$config=Join-Path $registry 'app.json'
if (Test-Path -LiteralPath $config) {
    $previous=Get-Content -LiteralPath $config -Raw | ConvertFrom-Json
    if ($previous.name -ne 'dorka' -or $previous.sourceRoot -ne $release.sourceRoot) { throw 'Existing registry belongs to another app.' }
}
$destination=Join-Path $registry ('releases\' + $release.release)
if (-not (Test-Path -LiteralPath $destination)) {
    New-Item -ItemType Directory -Path $destination -Force | Out-Null
    Get-ChildItem -LiteralPath $packageRoot | Copy-Item -Destination $destination -Recurse
}
& $PythonPath (Join-Path $destination 'release_tools.py') verify $destination
if ($LASTEXITCODE -ne 0) { throw 'Installed release verification failed.' }
$manager=Join-Path $destination 'service\manage_service.ps1'
if (Test-Path -LiteralPath $config) {
    $task=Get-ScheduledTask -TaskName 'Tailnet App - dorka' -ErrorAction SilentlyContinue
    if ($task) { & $manager -Action Stop -Config $config }
    Copy-Item -LiteralPath $config -Destination (Join-Path $registry ('previous-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.json'))
}
& $PythonPath (Join-Path $destination 'release_tools.py') backup $DataRoot (Join-Path $registry ('backups\cowork-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.sqlite3'))
if ($LASTEXITCODE -ne 0) { throw 'Close the existing Dorka app and retry; data was not replaced.' }
$manifest=[ordered]@{schema=1;name='dorka';release=$release.release;sourceRoot=$release.sourceRoot;dataRoot=$DataRoot;
    executable=$PythonPath;args=@((Join-Path $destination 'host\web_host.py'),'--data',$DataRoot,'--static',(Join-Path $destination 'web'),'--port','14630','--origin',$origin);
    cwd=$destination;port=14630;publicUrl=($origin+'/');healthUrl='http://127.0.0.1:14630/healthz';healthContains='dorka-mvp';pageContains='Dorka';
    env=@{PYTHONUTF8='1'};probeInterval=5;startupGrace=30;failureThreshold=3;restartMaxDelay=30}
$temporary=Join-Path $registry 'candidate.json'
$manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $temporary -Encoding utf8
Move-Item -LiteralPath $temporary -Destination $config -Force
& $manager -Action Install -Config $config -PythonPath $PythonPath
if (-not $?) { throw 'OS registration failed. Do not start an unmanaged replacement.' }
if (-not $route) {
    & $tailscale serve --bg --https=9449 http://127.0.0.1:14630
    if ($LASTEXITCODE -ne 0) { throw 'Private route setup failed; other routes were not changed.' }
}
& $manager -Action Start -Config $config
Write-Host ('Dorka activation requested. Verify with: ' + (Join-Path $destination 'Check-Dorka.ps1'))
Write-Host ('Open after verification: ' + $origin)
