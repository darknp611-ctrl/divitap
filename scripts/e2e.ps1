param(
    [string]$AvdName = "divitap_test",
    [string]$FlowsPath = ".maestro",
    # adb serial of a real phone to test on instead of the emulator (wipes the app's data on it).
    [string]$Device = "",
    # Skips the "erase the app's data" question for a real phone.
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

function Refresh-Env {
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
    if (-not $env:JAVA_HOME) {
        $env:JAVA_HOME = [System.Environment]::GetEnvironmentVariable("JAVA_HOME", "User")
    }
    if (-not $env:ANDROID_HOME) {
        $env:ANDROID_HOME = [System.Environment]::GetEnvironmentVariable("ANDROID_HOME", "User")
    }
}

Refresh-Env

$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot
try {
    if ($Device -and -not $Force) {
        $answer = Read-Host "This erases all DiviTap data on the phone. Type ERASE to go on"
        if ($answer -cne 'ERASE') { throw 'Stopped: nothing was changed on the phone.' }
    }
    if (-not $Device) {
        & "$PSScriptRoot\start-emulator.ps1" -AvdName $AvdName
        if ($LASTEXITCODE -ne 0) { throw "Failed to start emulator '$AvdName'." }
    }

    $sdk = $env:ANDROID_HOME
    if (-not $sdk) { $sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk" }
    $adb = Join-Path $sdk "platform-tools\adb.exe"

    $serial = if ($Device) { $Device } else { $null }
    $ErrorActionPreference = 'Continue'
    $devLines = & $adb devices 2>&1 | Out-String
    $ErrorActionPreference = 'Stop'
    foreach ($line in ($devLines -split "`r?`n")) {
        if (-not $serial -and $line.Trim() -match '^(emulator-\d+)\s+device$') {
            $serial = $Matches[1]
            break
        }
    }
    if (-not $serial) { throw "No running emulator found in adb devices." }

    $apk = $null
    $apkSearchPaths = @(
        (Join-Path $repoRoot "apps\mobile\android\app\build\outputs\apk\debug"),
        (Join-Path $repoRoot "android\app\build\outputs\apk\debug"),
        (Join-Path $repoRoot "build")
    )
    foreach ($dir in $apkSearchPaths) {
        if (Test-Path $dir) {
            $apk = Get-ChildItem -Path $dir -Recurse -Filter "*.apk" -ErrorAction SilentlyContinue |
                Sort-Object LastWriteTime -Descending |
                Select-Object -First 1
            if ($apk) { break }
        }
    }

    if ($apk) {
        Write-Output "Installing debug APK on ${serial}: $($apk.FullName)"
        $ErrorActionPreference = 'Continue'
        & $adb -s $serial install -r $apk.FullName
        $installExit = $LASTEXITCODE
        $ErrorActionPreference = 'Stop'
        if ($installExit -ne 0) { throw "adb install failed with exit code $installExit" }

        # Let the app reach the local Supabase at 127.0.0.1:54321 from the emulator.
        $ErrorActionPreference = 'Continue'
        & $adb -s $serial reverse tcp:54321 tcp:54321 | Out-Null
        $ErrorActionPreference = 'Stop'
    } else {
        Write-Output "No debug APK found; skipping APK install."
    }

    $resultsDir = Join-Path $repoRoot "test-results"
    if (-not (Test-Path $resultsDir)) {
        New-Item -ItemType Directory -Path $resultsDir -Force | Out-Null
    }

    $excludeTags = if ($Device) { 'capture,capture-prep,emulator-only' } else { 'capture,capture-prep' }
    $ErrorActionPreference = 'Continue'
    $failed = 0

    # 1. Capture: fresh install with the adb test package allowed, then post one fake payment, then check it.
    Write-Output "Preparing capture test on $serial..."
    & maestro --device $serial test "$FlowsPath\capture_prepare.yaml" --format=JUNIT --output="$resultsDir\junit-capture-prep.xml" --test-output-dir="$resultsDir"
    if ($LASTEXITCODE -ne 0) { $failed++ }
    & $adb -s $serial shell "cmd notification allow_listener com.divitap.app/com.divitap.capture.DiviTapNotificationListenerService" | Out-Null
    $bindDeadline = (Get-Date).AddSeconds(15)
    $isLive = $false
    while ((Get-Date) -lt $bindDeadline -and -not $isLive) {
        $dump = (& $adb -s $serial shell "dumpsys notification --noredact" | Out-String)
        $idx = $dump.IndexOf("Live notification listeners")
        if ($idx -ge 0) {
            $tail = $dump.Substring($idx, [Math]::Min(2500, $dump.Length - $idx))
            $endIdx = $tail.IndexOf("Snoozed notification listeners")
            $liveSection = if ($endIdx -gt 0) { $tail.Substring(0, $endIdx) } else { $tail }
            if ($liveSection -match "DiviTapNotificationListenerService") { $isLive = $true; break }
        }
        Start-Sleep -Milliseconds 500
    }
    $tag = "divitap_e2e_" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    & $adb -s $serial shell "cmd notification post -t 'Google Wallet' $tag 'Paid `$24.50 at Sweetgreen with Visa *4242'" | Out-Null
    Start-Sleep -Seconds 2
    & maestro --device $serial test "$FlowsPath\capture_smoke.yaml" --format=JUNIT --output="$resultsDir\junit-capture.xml" --test-output-dir="$resultsDir"
    if ($LASTEXITCODE -ne 0) { $failed++ }

    # 2. Everything else. Each flow starts from its own known state.
    Write-Output "Running Maestro flows in '$FlowsPath' on $serial..."
    & maestro --device $serial test $FlowsPath --exclude-tags=$excludeTags --format=JUNIT --output="$resultsDir\junit.xml" --test-output-dir="$resultsDir"
    if ($LASTEXITCODE -ne 0) { $failed++ }
    $maestroExit = if ($failed -gt 0) { 1 } else { 0 }
    $ErrorActionPreference = 'Stop'

    Write-Output "Saved results to $resultsDir"
    exit $maestroExit
} finally {
    Pop-Location
}
