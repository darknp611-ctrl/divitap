<#
Backs up the hosted DiviTap database with pg_dump.
Set the connection string in YOUR shell, never in a file:
  $env:DIVITAP_DB_URL = 'postgresql://postgres@db.<ref>.supabase.co:5432/postgres'
  $env:PGPASSWORD = '<password>'   # kept apart: a password inside the URL is visible in the process list
Use the direct connection (port 5432) or the session pooler, not the transaction pooler (pg_dump needs session mode).
Usage: ./scripts/db-backup.ps1 [-OutDir backups] [-Keep 14]
#>
param(
    [string]$OutDir = 'backups',
    [int]$Keep = 14
)
$ErrorActionPreference = 'Stop'

if (-not $env:DIVITAP_DB_URL) { throw 'Set DIVITAP_DB_URL first (see the header of this script).' }
if ($env:DIVITAP_DB_URL -match '//[^/@]+:[^/@]+@') { throw 'Take the password out of DIVITAP_DB_URL and put it in PGPASSWORD.' }
if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) { throw 'pg_dump not found. Install the PostgreSQL client tools (version 17 or newer).' }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$file = Join-Path $OutDir "divitap-$stamp.dump"

# Custom format is compressed and restorable with pg_restore. divitap holds all app data; the auth schema is
# included so accounts can be rebuilt on a fresh project, but without live sessions and one-time tokens.
# Passwords are hashes and emails are readable; treat the file as secret.
& pg_dump --dbname=$env:DIVITAP_DB_URL --format=custom --no-owner --no-privileges --schema=divitap --schema=auth `
    --exclude-table-data='auth.sessions' --exclude-table-data='auth.refresh_tokens' `
    --exclude-table-data='auth.one_time_tokens' --exclude-table-data='auth.flow_state' --exclude-table-data='auth.mfa_amr_claims' --file=$file
if ($LASTEXITCODE -ne 0) {
    Remove-Item -ErrorAction SilentlyContinue $file
    throw "pg_dump failed with exit code $LASTEXITCODE"
}
if ((Get-Item $file).Length -lt 1024) { throw "Backup $file is suspiciously small; do not trust it." }

Get-ChildItem $OutDir -Filter 'divitap-*.dump' | Sort-Object Name -Descending | Select-Object -Skip $Keep | Remove-Item
Write-Output "Backup written: $file ($([math]::Round((Get-Item $file).Length / 1KB)) KB). Keep it off git and off shared drives."
