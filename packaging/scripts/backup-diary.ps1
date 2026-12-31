# Daily rotated local backup for Velvet Journal on Windows (keeps last 7 ZIPs).
param(
  [string]$DataDir = "$PSScriptRoot\..\..\server\data",
  [string]$UploadsDir = "$PSScriptRoot\..\..\server\uploads",
  [string]$BackupDir = "$PSScriptRoot\..\..\backups"
)

$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$stage = Join-Path $BackupDir "stage-$stamp"
New-Item -ItemType Directory -Force -Path $stage | Out-Null

if (Test-Path (Join-Path $DataDir 'diary.db')) {
  Copy-Item (Join-Path $DataDir 'diary.db*') -Destination $stage -Force
}
if (Test-Path $UploadsDir) {
  Copy-Item $UploadsDir -Destination (Join-Path $stage 'uploads') -Recurse -Force
}

$zipPath = Join-Path $BackupDir "velvet-journal-$stamp.zip"
Compress-Archive -Path "$stage\*" -DestinationPath $zipPath -Force
Remove-Item $stage -Recurse -Force

# Keep last 7 backups
Get-ChildItem $BackupDir -Filter 'velvet-journal-*.zip' |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 7 |
  Remove-Item -Force

Write-Host "Backup saved: $zipPath"
