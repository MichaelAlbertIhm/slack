# Refresh only the self-contained sample UI used by the private mobile launcher.
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Split-Path -Parent $PSScriptRoot)).Path
$registry=Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'TailnetApps\dorka'
$config=Get-Content -LiteralPath (Join-Path $registry 'app.json') -Raw -Encoding utf8 | ConvertFrom-Json
if ($config.name -ne 'dorka' -or $config.transport -ne 'direct-tailnet-tls' -or $config.sourceRoot -ne $root) {throw 'No matching mobile deployment'}
$site=[Uri]$config.publicUrl
if ($site.Scheme -ne 'https' -or !$site.Host.EndsWith('.ts.net') -or $site.AbsolutePath -ne '/') {throw 'Unexpected mobile origin'}
$dir=Join-Path $registry 'runtime\demo'
$current=Join-Path $dir 'preview.html'
$source=Join-Path $root 'evidence\web-preview\index.html'
if (!(Test-Path -LiteralPath $current -PathType Leaf)) {throw 'Existing demo not found'}
if ((Get-Content -LiteralPath $source -Encoding utf8 -TotalCount 1) -notmatch '<title>Dorka UI preview') {throw 'Build the isolated preview first'}
$hash=(Get-FileHash -LiteralPath $source).Hash
if ((Get-FileHash -LiteralPath $current).Hash -eq $hash) {Write-Output 'Preview already current';return}
$version=Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$next=Join-Path $dir "$version-candidate.html"
$previous=Join-Path $dir "$version-previous.html"
Copy-Item -LiteralPath $source -Destination $next
if ((Get-FileHash -LiteralPath $next).Hash -ne $hash) {throw 'Candidate changed while copying'}
[IO.File]::Replace($next,$current,$previous)
try {
    $result=Invoke-WebRequest -UseBasicParsing -Uri ($config.publicUrl+'preview') -TimeoutSec 15
    $result.RawContentStream.Position=0
    if ((Get-FileHash -Algorithm SHA256 -InputStream $result.RawContentStream).Hash -ne $hash -or $result.Headers['Content-Security-Policy'] -notmatch 'sandbox allow-scripts') {throw 'Preview verification failed'}
} catch {
    if ((Get-FileHash -LiteralPath $current).Hash -eq $hash) {
        [IO.File]::Replace($previous,$current,(Join-Path $dir "$version-failed.html"))
    }
    throw
}
Write-Output "Verified private preview $hash"
