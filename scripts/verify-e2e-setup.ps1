$ErrorActionPreference = 'Continue'

$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
$env:JAVA_HOME = [System.Environment]::GetEnvironmentVariable("JAVA_HOME", "User")
$env:ANDROID_HOME = [System.Environment]::GetEnvironmentVariable("ANDROID_HOME", "User")

$repoRoot = Split-Path -Parent $PSScriptRoot
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android\Sdk" }
$adb = Join-Path $sdk "platform-tools\adb.exe"
$emulator = Join-Path $sdk "emulator\emulator.exe"

$results = New-Object System.Collections.Generic.List[object]
function Add-Check {
    param([string]$Name, [bool]$Passed, [string]$Details)
    $status = if ($Passed) { "PASS" } else { "FAIL" }
    $results.Add([PSCustomObject]@{ Check = $Name; Status = $status; Details = $Details })
}

# 1. java (17+)
$javaOut = (cmd /c "java -version 2>&1" | Out-String).Trim()
$javaVerOk = $javaOut -match 'version "(\d+)' -and ([int]$Matches[1] -ge 17)
Add-Check "java" $javaVerOk ($javaOut -split "`r?`n" | Select-Object -First 1)

# 2. adb
if (Test-Path $adb) {
    $adbOut = (& $adb version 2>&1 | Out-String).Trim()
    Add-Check "adb" ($LASTEXITCODE -eq 0) (($adbOut -split "`r?`n" | Select-Object -First 2) -join "; ")
} else {
    Add-Check "adb" $false "adb.exe not found"
}

# 3. emulator binary
if (Test-Path $emulator) {
    $emuOut = (& $emulator -version 2>&1 | Out-String).Trim()
    Add-Check "emulator binary" ($LASTEXITCODE -eq 0) ($emuOut -split "`r?`n" | Select-Object -First 1)
} else {
    Add-Check "emulator binary" $false "emulator.exe not found"
}

# 4. maestro
$maestroCmd = Get-Command maestro -ErrorAction SilentlyContinue
if ($maestroCmd) {
    $mVer = (& maestro --version 2>&1 | Out-String).Trim() -split "`r?`n" | Select-Object -Last 1
    Add-Check "maestro" ($LASTEXITCODE -eq 0) "maestro $mVer"
} else {
    Add-Check "maestro" $false "maestro not on PATH"
}

# 5. AVD exists
$avds = if (Test-Path $emulator) { (& $emulator -list-avds 2>&1 | Out-String) } else { "" }
$hasAvd = $avds -match "(?m)^divitap_test\r?$"
Add-Check "AVD exists" $hasAvd $(if ($hasAvd) { "divitap_test" } else { "divitap_test missing" })

# 6. emulator boots
Push-Location $repoRoot
try {
    $bootOut = (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\start-emulator.ps1" 2>&1 | Out-String).Trim()
    $bootOk = ($LASTEXITCODE -eq 0) -and ($bootOut -match "emulator ready")
    Add-Check "emulator boots" $bootOk $(if ($bootOk) { "emulator ready" } else { $bootOut })

    $emuSerial = $null
    $devOut = (& $adb devices 2>&1 | Out-String)
    foreach ($line in ($devOut -split "`r?`n")) {
        if ($line.Trim() -match '^(emulator-\d+)\s+device$') {
            $emuSerial = $Matches[1]
            break
        }
    }

    # 7. smoke flow passes
    if ($bootOk -and $maestroCmd -and $emuSerial) {
        $smokeOut = (& maestro --device $emuSerial test ".maestro\smoke_settings.yaml" 2>&1 | Out-String).Trim()
        $smokeOk = ($LASTEXITCODE -eq 0)
        Add-Check "smoke flow passes" $smokeOk $(if ($smokeOk) { "smoke_settings.yaml passed on $emuSerial" } else { ($smokeOut -split "`r?`n" | Select-Object -Last 3) -join " " })
    } else {
        Add-Check "smoke flow passes" $false "Skipped because emulator or maestro failed"
    }

    # 8. notification injection works
    if ($bootOk -and (Test-Path $adb)) {
        & $adb -e shell "cmd notification post -t 'Test' divitap_test 'Hello from adb'" 2>&1 | Out-Null
        Start-Sleep -Seconds 1
        $nList = (& $adb -e shell cmd notification list 2>&1 | Out-String)
        $nOk = $nList -match "divitap_test"
        Add-Check "notification injection works" $nOk $(if ($nOk) { "divitap_test active in notification list" } else { "divitap_test not found" })
    } else {
        Add-Check "notification injection works" $false "Skipped because emulator or adb failed"
    }
} finally {
    Pop-Location
}

$results | Format-Table -AutoSize
$failed = @($results | Where-Object { $_.Status -eq "FAIL" })
if ($failed.Count -gt 0) { exit 1 } else { exit 0 }
