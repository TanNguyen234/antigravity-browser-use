param(
  [string]$PluginDir = "$HOME\.gemini\config\plugins\browser-use",
  [switch]$SkipOverlayBuild
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot

Write-Host "==> Checking prerequisites..." -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js 18+ is required. Install from https://nodejs.org/"
}

$cua = Get-Command cua-driver -ErrorAction SilentlyContinue
if (-not $cua) {
  $defaultCua = Join-Path $env:LOCALAPPDATA "Programs\Cua\cua-driver\bin\cua-driver.exe"
  if (-not (Test-Path $defaultCua)) {
    Write-Host "cua-driver not found. Installing via official script..." -ForegroundColor Yellow
    irm https://cua.ai/driver/install.ps1 | iex
  }
}

Write-Host "==> Installing plugin to $PluginDir ..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $PluginDir | Out-Null
$items = @("plugin.json", "mcp_config.json", "hooks.json", "package.json", "LICENSE", "README.md", "README.vi.md", "CHANGELOG.md", "assets", "rules", "skills", "scripts")
foreach ($item in $items) {
  $src = Join-Path $repoRoot $item
  $dest = Join-Path $PluginDir $item
  if (-not (Test-Path $src)) { continue }
  if (Test-Path $src -PathType Container) {
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    Copy-Item -Recurse -Force (Join-Path $src "*") $dest
  } else {
    Copy-Item -Force $src $dest
  }
}

if (-not $SkipOverlayBuild) {
  Write-Host "==> Pre-compiling Win32 glass border overlay into cache..." -ForegroundColor Cyan
  & (Join-Path $PSScriptRoot "build-overlay.ps1")
}

Write-Host "Done! Reload plugins in Antigravity Customizations to activate browser-use." -ForegroundColor Green
