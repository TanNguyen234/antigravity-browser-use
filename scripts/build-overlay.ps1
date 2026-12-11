param(
  [string]$OutPath = ""
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$csPath = Join-Path $scriptDir "overlay\agy-border-overlay.cs"

if (-not (Test-Path $csPath)) {
  throw "Source not found: $csPath"
}

$cscCandidates = @(
  (Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"),
  (Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe")
)
$csc = $cscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $csc) {
  throw ".NET Framework 4.x csc.exe not found."
}

if (-not $OutPath) {
  $sha = (Get-FileHash -Algorithm SHA256 $csPath).Hash.Substring(0, 12).ToLowerInvariant()
  $cacheDir = Join-Path $env:TEMP "agy-border-cache"
  New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null
  $OutPath = Join-Path $cacheDir "agy-border-overlay-$sha.exe"
} else {
  $parent = Split-Path -Parent $OutPath
  if ($parent) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
}

& $csc /nologo /target:winexe /optimize+ /r:System.Drawing.dll /r:System.Windows.Forms.dll "/out:$OutPath" $csPath
if ($LASTEXITCODE -ne 0) {
  throw "csc.exe failed with exit code $LASTEXITCODE"
}

Write-Host "Built overlay: $OutPath"
