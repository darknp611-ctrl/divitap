$ErrorActionPreference = 'Continue'

$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
$env:JAVA_HOME = [System.Environment]::GetEnvironmentVariable("JAVA_HOME", "User")
$env:ANDROID_HOME = [System.Environment]::GetEnvironmentVariable("ANDROID_HOME", "User")

$repoRoot = Split-Path -Parent $PSScriptRoot
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android\Sdk" }
$adbExe = Join-Path $sdk "platform-tools\adb.exe"
$emulatorExe = Join-Path $sdk "emulator\emulator.exe"
$sdkMgr = Join-Path $sdk "cmdline-tools\latest\bin\sdkmanager.bat"

$results = New-Object System.Collections.Generic.List[object]
function Add-Check {
    param([string]$Name, [bool]$Passed, [string]$Details)
    $status = if ($Passed) { "PASS" } else { "FAIL" }
    $results.Add([PSCustomObject]@{ Check = $Name; Status = $status; Details = $Details })
}

# 1. git + user config
$gitVer = (& git --version 2>&1 | Out-String).Trim()
$gitName = (& git config --global user.name 2>&1 | Out-String).Trim()
$gitEmail = (& git config --global user.email 2>&1 | Out-String).Trim()
$gitOk = ($gitVer -match "git version") -and ($gitName.Length -gt 0) -and ($gitEmail.Length -gt 0)
Add-Check "git + user config" $gitOk "$gitVer ($gitName <$gitEmail>)"

# 2. gh auth
$ghOut = (& gh auth status 2>&1 | Out-String)
$ghOk = ($LASTEXITCODE -eq 0) -and ($ghOut -match "Logged in")
Add-Check "gh auth" $ghOk $(if ($ghOk) { "Logged in" } else { "Not authenticated" })

# 3. node
$nodeVer = (& node -v 2>&1 | Out-String).Trim()
Add-Check "node" ($LASTEXITCODE -eq 0 -and $nodeVer -match "^v\d+") $nodeVer

# 4. npm
$npmVer = (& npm -v 2>&1 | Out-String).Trim()
Add-Check "npm" ($LASTEXITCODE -eq 0 -and $npmVer -match "^\d+") $npmVer

# 5. java + JAVA_HOME
$javaOut = (cmd /c "java -version 2>&1" | Out-String).Trim()
$javaOk = ($javaOut -match 'version "(\d+)' -and ([int]$Matches[1] -ge 17)) -and ($env:JAVA_HOME -and (Test-Path $env:JAVA_HOME))
Add-Check "java + JAVA_HOME" $javaOk "$($javaOut -split "`r?`n" | Select-Object -First 1) | JAVA_HOME=$env:JAVA_HOME"

# 6. ANDROID_HOME
$ahOk = $env:ANDROID_HOME -and (Test-Path $env:ANDROID_HOME)
Add-Check "ANDROID_HOME" $ahOk "$env:ANDROID_HOME"

# 7. adb
$adbOut = if (Test-Path $adbExe) { (& $adbExe version 2>&1 | Out-String).Trim() } else { "" }
Add-Check "adb" ($adbOut -match "Android Debug Bridge") (($adbOut -split "`r?`n" | Select-Object -First 2) -join "; ")

# 8. sdkmanager
if (Test-Path $sdkMgr) {
    $sdkOut = (& $sdkMgr --list_installed 2>&1 | Out-String)
    $sdkOk = ($LASTEXITCODE -eq 0) -and ($sdkOut -match "platform-tools")
    Add-Check "sdkmanager" $sdkOk $(if ($sdkOk) { "cmdline-tools;latest operational" } else { "sdkmanager check failed" })
} else {
    Add-Check "sdkmanager" $false "sdkmanager.bat not found"
}

# 9. docker
$dockerVer = (& docker version --format "{{.Client.Version}} / {{.Server.Version}}" 2>&1 | Out-String).Trim()
Add-Check "docker" ($LASTEXITCODE -eq 0 -and $dockerVer -match "\d+\.\d+") "Docker $dockerVer"

# 10. supabase CLI
Push-Location $repoRoot
try {
    $supaVer = (& npx supabase --version 2>&1 | Out-String).Trim() -split "`r?`n" | Select-Object -Last 1
    Add-Check "supabase CLI" ($LASTEXITCODE -eq 0 -and $supaVer -match "\d+\.\d+") "supabase $supaVer"
} finally {
    Pop-Location
}

# 11. maestro
$maestroCmd = Get-Command maestro -ErrorAction SilentlyContinue
if ($maestroCmd) {
    $mVer = (& maestro --version 2>&1 | Out-String).Trim() -split "`r?`n" | Select-Object -Last 1
    Add-Check "maestro" ($LASTEXITCODE -eq 0) "maestro $mVer"
} else {
    Add-Check "maestro" $false "maestro not on PATH"
}

# 12. AVD exists
$avds = if (Test-Path $emulatorExe) { (& $emulatorExe -list-avds 2>&1 | Out-String) } else { "" }
$hasAvd = $avds -match "(?m)^divitap_test\r?$"
Add-Check "AVD exists" $hasAvd $(if ($hasAvd) { "divitap_test" } else { "divitap_test missing" })

# 13-15. emulator boots, smoke flow, notification injection
Push-Location $repoRoot
try {
    $bootOut = (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\start-emulator.ps1" 2>&1 | Out-String).Trim()
    $bootOk = ($LASTEXITCODE -eq 0) -and ($bootOut -match "emulator ready")
    Add-Check "emulator boots" $bootOk $(if ($bootOk) { "emulator ready" } else { $bootOut })

    $emuSerial = $null
    if (Test-Path $adbExe) {
        $devOut = (& $adbExe devices 2>&1 | Out-String)
        foreach ($line in ($devOut -split "`r?`n")) {
            if ($line.Trim() -match '^(emulator-\d+)\s+device$') {
                $emuSerial = $Matches[1]
                break
            }
        }
    }

    if ($bootOk -and $maestroCmd -and $emuSerial) {
        $smokeOut = (& maestro --device $emuSerial test ".maestro\smoke_settings.yaml" 2>&1 | Out-String).Trim()
        $smokeOk = ($LASTEXITCODE -eq 0)
        Add-Check "smoke flow" $smokeOk $(if ($smokeOk) { "smoke_settings.yaml passed on $emuSerial" } else { ($smokeOut -split "`r?`n" | Select-Object -Last 3) -join " " })
    } else {
        Add-Check "smoke flow" $false "Skipped because emulator or maestro failed"
    }

    if ($bootOk -and (Test-Path $adbExe) -and $emuSerial) {
        & $adbExe -s $emuSerial shell "cmd notification post -t 'Test' divitap_test 'Hello from adb'" 2>&1 | Out-Null
        Start-Sleep -Seconds 1
        $nList = (& $adbExe -s $emuSerial shell cmd notification list 2>&1 | Out-String)
        $nOk = $nList -match "divitap_test"
        Add-Check "notification injection" $nOk $(if ($nOk) { "divitap_test active in notification list ($emuSerial)" } else { "divitap_test not found" })
    } else {
        Add-Check "notification injection" $false "Skipped because emulator or adb failed"
    }
} finally {
    Pop-Location
}

$results | Format-Table -AutoSize
$failed = @($results | Where-Object { $_.Status -eq "FAIL" })
if ($failed.Count -gt 0) { exit 1 } else { exit 0 }
