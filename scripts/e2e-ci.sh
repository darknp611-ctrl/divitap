#!/usr/bin/env bash
# Runs the Maestro flows on the emulator of .github/workflows/e2e.yml. On a Windows PC use scripts/e2e.ps1.
# Usage: scripts/e2e-ci.sh offline|sync
set -u
suite=$1
out=test-results
failed=0
mkdir -p "$out"

run() { # name, then the arguments of "maestro test"
  local name=$1
  shift
  maestro test "$@" --format junit --output "$out/$name.xml" --test-output-dir "$out/$name" || failed=1
}

# Clearing a running app makes Android remove its window a moment later, which can kill the app that the next
# flow has just started. So clear it here and wait, before the flow clears it again.
fresh() {
  adb shell am force-stop com.divitap.app
  adb shell pm clear com.divitap.app > /dev/null
  sleep 3
}

adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk || exit 1

if [ "$suite" = sync ]; then
  adb reverse tcp:54321 tcp:54321
  # group1 checks the sign-up page of a build that has a server address, which only this build has.
  for flow in .maestro/group1_onboarding_auth.yaml .maestro/sync1_identity_link.yaml .maestro/sync2_invitations.yaml; do
    fresh
    run "$(basename "$flow" .yaml)" "$flow" -e "JOIN_EMAIL=join-${GITHUB_RUN_ID:-local}@example.com"
  done
else
  # Capture: a fresh app, notification access, one fake payment, then the check.
  run capture-prepare .maestro/capture_prepare.yaml
  adb shell cmd notification allow_listener com.divitap.app/com.divitap.capture.DiviTapNotificationListenerService
  for _ in $(seq 30); do
    adb shell dumpsys notification --noredact | sed -n '/Live notification listeners/,/Snoozed notification listeners/p' | grep -q DiviTapNotificationListenerService && break
    sleep 0.5
  done
  adb shell "cmd notification post -t 'Google Wallet' divitap_e2e 'Paid \$24.50 at Sweetgreen with Visa *4242'"
  sleep 2
  run capture .maestro/capture_smoke.yaml
  for flow in .maestro/*.yaml; do
    grep -qE '^  - (capture|capture-prep|sync|group1)$' "$flow" && continue
    fresh
    run "$(basename "$flow" .yaml)" "$flow"
  done
fi
exit $failed
