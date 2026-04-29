#Requires -Version 7
<#
.SYNOPSIS
    Build tauri-plugin-native-ui for Windows.

.PARAMETER Run
    After building, launch the kitchen-sink-react example in Tauri dev mode.

.PARAMETER Clean
    Remove all build outputs and caches before building (full rebuild).

.EXAMPLE
    .\build.ps1              # incremental build
    .\build.ps1 -Clean       # clean + full rebuild
    .\build.ps1 -Run         # incremental build then launch example
    .\build.ps1 -Clean -Run  # clean rebuild then launch example
#>
param(
    [switch]$Run,
    [switch]$Clean
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

function Step($label) {
    Write-Host ""
    Write-Host "==> $label" -ForegroundColor Cyan
}

function Skip($label) {
    Write-Host "    $label" -ForegroundColor DarkGray
}

function Ok($label) {
    Write-Host "    $label" -ForegroundColor Green
}

function Fail($label) {
    Write-Host ""
    Write-Host "FAILED: $label" -ForegroundColor Red
    exit 1
}

# ---------------------------------------------------------------------------
# Step 0: Clean
# ---------------------------------------------------------------------------
if ($Clean) {
    Step "Clean"

    $cargoTarget = Join-Path $root "target"
    if (Test-Path $cargoTarget) {
        Remove-Item $cargoTarget -Recurse -Force
        Ok "Removed target/"
    }

    Get-ChildItem -Path (Join-Path $root "packages") -Directory | ForEach-Object {
        $dist = Join-Path $_.FullName "dist"
        if (Test-Path $dist) {
            Remove-Item $dist -Recurse -Force
            Ok "Removed $($_.Name)/dist"
        }
        $viteCache = Join-Path $_.FullName "node_modules/.vite"
        if (Test-Path $viteCache) {
            Remove-Item $viteCache -Recurse -Force
            Ok "Removed $($_.Name)/node_modules/.vite"
        }
    }

    $stamp = Join-Path $root ".js-build-stamp"
    if (Test-Path $stamp) {
        Remove-Item $stamp -Force
        Ok "Removed .js-build-stamp"
    }
}

# ---------------------------------------------------------------------------
# Step 1: pnpm install
# Cache: skip when node_modules/.modules.yaml is newer than pnpm-lock.yaml
# ---------------------------------------------------------------------------
Step "pnpm install"

$lockFile    = Join-Path $root "pnpm-lock.yaml"
$modulesYaml = Join-Path $root "node_modules/.modules.yaml"

$needInstall = $true
if ((Test-Path $modulesYaml) -and (Test-Path $lockFile)) {
    $lockMtime    = (Get-Item $lockFile).LastWriteTime
    $modulesMtime = (Get-Item $modulesYaml).LastWriteTime
    if ($modulesMtime -ge $lockMtime) {
        $needInstall = $false
        Skip "node_modules up to date (cache hit)"
    }
}

if ($needInstall) {
    Set-Location $root
    pnpm install --frozen-lockfile
    if ($LASTEXITCODE -ne 0) { Fail "pnpm install" }
    Ok "Done"
}

# ---------------------------------------------------------------------------
# Step 2: JS packages build
# Cache: skip when .js-build-stamp is newer than all packages/*/src files
# ---------------------------------------------------------------------------
Step "JS packages build"

$stamp = Join-Path $root ".js-build-stamp"

$newestSrc = Get-ChildItem -Path (Join-Path $root "packages") -Recurse -File |
    Where-Object { $_.FullName -notmatch "\\(node_modules|dist)\\" } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

$needJsBuild = $true
if ((Test-Path $stamp) -and ($null -ne $newestSrc)) {
    $stampMtime = (Get-Item $stamp).LastWriteTime
    if ($stampMtime -gt $newestSrc.LastWriteTime) {
        $needJsBuild = $false
        Skip "JS packages up to date (cache hit)"
    }
}

if ($needJsBuild) {
    Set-Location $root
    pnpm --filter "./packages/*" --if-present build
    if ($LASTEXITCODE -ne 0) { Fail "pnpm packages build" }
    New-Item -ItemType File -Path $stamp -Force | Out-Null
    Ok "Done"
}

# ---------------------------------------------------------------------------
# Step 3: Rust build
# Cargo handles incremental compilation — no explicit cache check needed.
# ---------------------------------------------------------------------------
Step "Rust build"

Set-Location $root
cargo build --workspace
if ($LASTEXITCODE -ne 0) { Fail "cargo build --workspace" }
Ok "Done"

# ---------------------------------------------------------------------------
# Step 4: Run (optional)
# kitchen-sink-react dev server — requires task 19 Tauri scaffolding.
# ---------------------------------------------------------------------------
if ($Run) {
    Step "Run kitchen-sink-react"
    Set-Location $root
    pnpm --filter kitchen-sink-react dev
    if ($LASTEXITCODE -ne 0) { Fail "pnpm --filter kitchen-sink-react dev" }
}

Write-Host ""
Write-Host "Build complete." -ForegroundColor Green
