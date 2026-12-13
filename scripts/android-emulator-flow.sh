#!/usr/bin/env bash
# ANDROID EMULATOR OR PHONE FLOW. Walks the app screen by screen on one attached device and keeps a
# screenshot of each. This is a flow driver, not a printer or a store test: it never buys anything, never
# prints, and never changes a console. It only proves the app launches, each screen opens, and the process
# stays up with no crash.
#
# Usage:
#   scripts/android-emulator-flow.sh path/to/app-release.apk [output folder]
#
# Start an emulator first, or connect one phone with USB debugging on. Exactly one device must be attached.
# Screenshots land in docs/proof/android by default. Exit 1 on the first failed step.
set -euo pipefail

PKG="com.gatheringmoss.labelleaf"
ACTIVITY="$PKG/.MainActivity"
APK="${1:-}"
OUT="${2:-docs/proof/android}"

if [ -z "$APK" ]; then
  echo "usage: $0 path/to/app.apk [output folder]" >&2
  exit 2
fi
[ -f "$APK" ] || { echo "FAIL: no APK at $APK" >&2; exit 2; }
command -v adb >/dev/null || { echo "FAIL: adb is not on PATH" >&2; exit 2; }

DEVICES="$(adb devices | awk 'NR>1 && $2=="device" {print $1}')"
COUNT="$(printf '%s\n' "$DEVICES" | grep -c . || true)"
if [ "$COUNT" != "1" ]; then
  echo "FAIL: exactly one device must be attached, found $COUNT" >&2
  adb devices
  exit 1
fi
SERIAL="$(printf '%s\n' "$DEVICES" | head -n 1)"
echo "device: $SERIAL"
adb -s "$SERIAL" shell getprop ro.build.version.release

mkdir -p "$OUT"
FAIL=0
shot() {
  local name="$1"
  adb -s "$SERIAL" shell screencap -p "/sdcard/labelleaf-$name.png"
  adb -s "$SERIAL" pull "/sdcard/labelleaf-$name.png" "$OUT/$name.png" >/dev/null
  adb -s "$SERIAL" shell rm -f "/sdcard/labelleaf-$name.png"
  echo "shot:   $OUT/$name.png"
}
alive() {
  local pid
  pid="$(adb -s "$SERIAL" shell pidof "$PKG" || true)"
  if [ -z "$pid" ]; then echo "FAIL: $PKG is not running"; FAIL=1; else echo "pid:    $pid"; fi
}
open() {
  local route="$1" name="$2"
  echo "--- $route"
  adb -s "$SERIAL" shell am start -W -a android.intent.action.VIEW -d "labelleaf://$route" "$PKG" >/dev/null
  sleep 2
  alive
  shot "$name"
}

echo "--- install"
adb -s "$SERIAL" install -r "$APK" >/dev/null
adb -s "$SERIAL" shell pm list packages | grep -qx "package:$PKG" || { echo "FAIL: $PKG is not installed"; exit 1; }

echo "--- clear old crash log, launch empty"
adb -s "$SERIAL" logcat -c || true
adb -s "$SERIAL" shell am force-stop "$PKG"
adb -s "$SERIAL" shell am start -W -n "$ACTIVITY" >/dev/null
sleep 3
alive
shot 01-queue

open add      02-add
open cuttings 03-cuttings
open print    04-print
open calibrate 05-calibrate
open settings 06-settings
open paywall  07-paywall
open settings 08-settings-return

echo "--- crash scan"
if adb -s "$SERIAL" logcat -d -t 2000 | grep -q "FATAL EXCEPTION"; then
  echo "FAIL: a fatal exception was logged during the flow"
  adb -s "$SERIAL" logcat -d -t 2000 | grep -A 20 "FATAL EXCEPTION" || true
  FAIL=1
else
  echo "ok:     no fatal exception in the last 2000 log lines"
fi

echo "--- manual steps this script cannot do"
echo "print dialog page range, copies, cancel, Save as PDF, then a measured Avery 8257 and 5160 sheet"
echo "a real Play purchase, restore, cancel, and paid use after one day offline"

if [ "$FAIL" = 0 ]; then echo "DEVICE FLOW: PASS"; else echo "DEVICE FLOW: FAIL"; exit 1; fi
