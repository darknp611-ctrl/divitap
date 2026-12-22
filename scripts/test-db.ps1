$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot
try {
    # Only this project's container: another project's local database must never get our migrations.
    $projectId = [regex]::Match((Get-Content 'supabase\config.jsonc' -Raw), '"project_id":\s*"([^"]+)"').Groups[1].Value
    # Check local Supabase DB container or Postgres connection
    $dbContainer = (& docker ps --filter "name=supabase_db_$projectId" --format "{{.Names}}" 2>$null | Select-Object -First 1)
    if (-not $dbContainer) {
        Write-Error "Local Supabase Postgres container is not running. Start it with: npx supabase start"
    }

    $migrations = Get-ChildItem "supabase\migrations\*.sql" | Sort-Object Name
    foreach ($m in $migrations) {
        Write-Output "Applying migration: $($m.Name)"
        Get-Content $m.FullName -Raw | docker exec -i $dbContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Migration failed: $($m.Name)" }
    }

    $tests = Get-ChildItem "supabase\tests\*.sql" | Sort-Object Name
    foreach ($t in $tests) {
        Write-Output "Running DB test: $($t.Name)"
        Get-Content $t.FullName -Raw | docker exec -i $dbContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "DB test failed: $($t.Name)" }
    }

    Write-Output "DB tests PASSED."
} finally {
    Pop-Location
}
