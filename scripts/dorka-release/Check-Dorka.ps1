[CmdletBinding()]
param([string]$PythonPath='C:\Python312\python.exe')
$ErrorActionPreference='Stop'
$config=Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'TailnetApps\dorka\app.json'
& (Join-Path $PSScriptRoot 'service\manage_service.ps1') -Action Status -Config $config
& $PythonPath (Join-Path $PSScriptRoot 'service\verify_service.py') --config $config --output (Join-Path (Split-Path $config) 'verification.json')
if ($LASTEXITCODE -ne 0) { throw 'Dorka is not verified as available. Inspect the registry logs.' }
