param(
    [string]$AvdName = "divitap_test",
    [int]$TimeoutSeconds = 180,
    [switch]$Headless
)

$ErrorActionPreference = 'Stop'

$sdk = $env:ANDROID_HOME
if (-not $sdk) {
    $sdk = [System.Environment]::GetEnvironmentVariable("ANDROID_HOME", "User")
}
if (-not $sdk) {
    $sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
}

$adb = Join-Path $sdk "platform-tools\adb.exe"
$emulator = Join-Path $sdk "emulator\emulator.exe"

if (-not (Test-Path $adb)) { throw "adb.exe not found at $adb" }
if (-not (Test-Path $emulator)) { throw "emulator.exe not found at $emulator" }

function Invoke-Adb {
    param([string[]]$AdbArgs)
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $adb @AdbArgs 2>&1 | Out-String
    } finally {
        $ErrorActionPreference = $prev
    }
}

function Get-RunningEmulatorSerial {
    $out = Invoke-Adb @("devices")
    foreach ($line in ($out -split "`r?`n")) {
        if ($line.Trim() -match '^(emulator-\d+)\s+device$') {
            return $Matches[1]
        }
    }
    return $null
}

Invoke-Adb @("start-server") | Out-Null
$serial = Get-RunningEmulatorSerial
if (-not $serial) {
    Write-Output "Starting AVD '$AvdName'..."
    $emuArgs = @("-avd", $AvdName, "-no-boot-anim")
    if ($Headless) {
        $emuArgs += "-no-window"
    }
    Start-Process -FilePath $emulator -ArgumentList $emuArgs -WindowStyle Normal | Out-Null
} else {
    Write-Output "Emulator already connected ($serial)."
}

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
while (-not $serial -and (Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 2
    $serial = Get-RunningEmulatorSerial
}

if (-not $serial) {
    throw "Timed out waiting for emulator device to appear in adb devices."
}

while ((Get-Date) -lt $deadline) {
    $booted = (Invoke-Adb @("-s", $serial, "shell", "getprop", "sys.boot_completed")).Trim()
    if ($booted -eq "1") {
        $pmReady = Invoke-Adb @("-s", $serial, "shell", "pm", "path", "android")
        if ($pmReady -match "package:") {
            Invoke-Adb @("-s", $serial, "shell", "wm", "dismiss-keyguard") | Out-Null
            Invoke-Adb @("-s", $serial, "shell", "cmd", "statusbar", "collapse") | Out-Null
            Write-Output "emulator ready"
            exit 0
        }
    }
    Start-Sleep -Seconds 2
}

throw "Timed out waiting for emulator '$serial' to finish booting."
