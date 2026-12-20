<#
Backs up the hosted DiviTap database with pg_dump.
Set the connection string in YOUR shell, never in a file:
  $env:DIVITAP_DB_URL = 'postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres'
Use the direct connection (port 5432) or the session pooler, not the transaction pooler (pg_dump needs session mode).
Usage: ./scripts/db-backup.ps1 [-OutDir backups] [-Keep 14]
#>
param(
    [string]$OutDir = 'backups',
    [int]$Keep = 14
)
$ErrorActionPreference = 'Stop'

if (-not $env:DIVITAP_DB_URL) { throw 'Set DIVITAP_DB_URL first (see the header of this script).' }
if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) { throw 'pg_dump not found. Install the PostgreSQL client tools (version 17 or newer).' }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$file = Join-Path $OutDir "divitap-$stamp.dump"

# Custom format is compressed and restorable with pg_restore. divitap holds all app data; auth.users is dumped
# data-only so accounts can be rebuilt on a fresh project. Passwords are hashes; treat the file as secret.
& pg_dump --dbname=$env:DIVITAP_DB_URL --format=custom --no-owner --no-privileges --schema=divitap --schema=auth --file=$file
if ($LASTEXITCODE -ne 0) {
    Remove-Item -ErrorAction SilentlyContinue $file
    throw "pg_dump failed with exit code $LASTEXITCODE"
}
if ((Get-Item $file).Length -lt 1024) { throw "Backup $file is suspiciously small; do not trust it." }

Get-ChildItem $OutDir -Filter 'divitap-*.dump' | Sort-Object Name -Descending | Select-Object -Skip $Keep | Remove-Item
Write-Output "Backup written: $file ($([math]::Round((Get-Item $file).Length / 1KB)) KB). Keep it off git and off shared drives."
