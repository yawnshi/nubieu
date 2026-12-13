$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent $PSScriptRoot
$ManifestPath = Join-Path $RootDir 'manifest.json'
$Manifest = Get-Content -Raw -Path $ManifestPath | ConvertFrom-Json
$Version = $Manifest.version

$DistDir = Join-Path $RootDir 'dist'
$StageDir = Join-Path $DistDir 'stage'
$ZipPath = Join-Path $DistDir "nubieu-v$Version.zip"

if (Test-Path $StageDir) {
    Remove-Item -Recurse -Force $StageDir
}
if (Test-Path $ZipPath) {
    Remove-Item -Force $ZipPath
}

New-Item -ItemType Directory -Force -Path $StageDir | Out-Null

$IncludeItems = @('manifest.json', '_locales', 'icons', 'src')
foreach ($item in $IncludeItems) {
    $srcPath = Join-Path $RootDir $item
    if (-not (Test-Path $srcPath)) {
        throw "Required runtime path missing: $srcPath"
    }
    Copy-Item -Recurse -Force -Path $srcPath -Destination $StageDir
}

Compress-Archive -Path (Join-Path $StageDir '*') -DestinationPath $ZipPath -CompressionLevel Optimal
Remove-Item -Recurse -Force $StageDir

Write-Output "Created package: $ZipPath"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$Archive = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
try {
    foreach ($entry in $Archive.Entries) {
        Write-Output "  $($entry.FullName) ($($entry.Length) bytes)"
    }
} finally {
    $Archive.Dispose()
}
