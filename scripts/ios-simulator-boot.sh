#!/usr/bin/env bash
# Creates and boots one fresh iPhone simulator for the screenshot workflow.
# Usage: ios-simulator-boot.sh [device name] [record file]
# Prints the device UDID on the last line and nothing else on stdout. Detail goes to stderr, and the
# exact device type, runtime, selection rule and UDID go to the record file when one is named.
# No credentials, no network, no store. iPhone only: LabelLeaf sets supportsTablet false.
#
# Selection is deterministic and the words say exactly what the code does, in three tiers:
#   1. the last iPhone <number> Pro Max device type in version sort;
#   2. otherwise the last plain iPhone <number> device type in version sort, where plain means the
#      listed name is exactly "iPhone <number>" before its identifier, so no Pro, no e model and no
#      SE can be picked by this tier;
#   3. otherwise the last remaining iPhone device type in version sort, whatever model that is, said
#      plainly and recorded exactly. This tier is never called plain or newest.
# Lines the runner marks unavailable are excluded from every runtime and device type lookup,
# so an unavailable newer runtime or model is never selected. Version sort is sort -V over the
# remaining device type identifiers the runner lists. Which models a real
# runner lists, and whether one boots, is unproved until a real run.
set -euo pipefail

NAME="${1:-LabelLeaf Shots}"
RECORD="${2:-}"

# Each lookup is a pipeline that may find nothing. Under pipefail the `|| true` keeps a miss from
# ending the script, so the plain message or the next tier below is reachable. An empty result
# after every tier still fails closed.
RUNTIME="$(xcrun simctl list runtimes | grep -E '^iOS [0-9]' | grep -vi unavailable | grep -o 'com\.apple\.CoreSimulator\.SimRuntime\.iOS-[0-9-]*' | sort -V | tail -n 1 || true)"
if [ -z "$RUNTIME" ]; then
  echo "FAIL: no iOS simulator runtime is installed on this runner" >&2
  exit 1
fi

SELECTION="last iPhone Pro Max device type in version sort"
TYPE="$(xcrun simctl list devicetypes | grep -E '^[[:space:]]*iPhone [0-9]+ Pro Max' | grep -vi unavailable | grep -o 'com\.apple\.CoreSimulator\.SimDeviceType\.iPhone-[0-9A-Za-z-]*' | sort -V | tail -n 1 || true)"
if [ -z "$TYPE" ]; then
  # No Pro Max on this image. Plain means the name ends at the number: "iPhone 17 (" matches,
  # "iPhone 17 Pro (" and "iPhone 16e (" do not.
  SELECTION="no Pro Max; last plain iPhone <number> device type in version sort"
  TYPE="$(xcrun simctl list devicetypes | grep -E '^[[:space:]]*iPhone [0-9]+ \(' | grep -vi unavailable | grep -o 'com\.apple\.CoreSimulator\.SimDeviceType\.iPhone-[0-9A-Za-z-]*' | sort -V | tail -n 1 || true)"
  if [ -n "$TYPE" ]; then
    echo "no iPhone Pro Max device type found; using the last plain iPhone device type in version sort: $TYPE" >&2
  fi
fi
if [ -z "$TYPE" ]; then
  SELECTION="no Pro Max and no plain iPhone; last remaining iPhone device type in version sort"
  TYPE="$(xcrun simctl list devicetypes | grep -E '^[[:space:]]*iPhone ' | grep -vi unavailable | grep -o 'com\.apple\.CoreSimulator\.SimDeviceType\.iPhone-[0-9A-Za-z-]*' | sort -V | tail -n 1 || true)"
  if [ -n "$TYPE" ]; then
    echo "no iPhone Pro Max and no plain iPhone device type found; using the last remaining iPhone device type in version sort, whatever model it is: $TYPE" >&2
  fi
fi
if [ -z "$TYPE" ]; then
  echo "FAIL: no iPhone device type is installed on this runner" >&2
  exit 1
fi

# A rerun must not reuse old state: delete any device with this name first. The list is its own
# assignment, not a process substitution, so a failing simctl list fails the script instead of
# looking like no old device.
OLD_DEVICES="$(xcrun simctl list devices | sed -n "s/^[[:space:]]*$NAME (\([0-9A-F-]*\)).*/\1/p")"
if [ -n "$OLD_DEVICES" ]; then
  while read -r OLD; do
    [ -n "$OLD" ] || continue
    echo "deleting old simulator $OLD" >&2
    xcrun simctl delete "$OLD" >/dev/null 2>&1 || true
  done <<< "$OLD_DEVICES"
fi

echo "runtime: $RUNTIME" >&2
echo "device type: $TYPE" >&2
echo "selection: $SELECTION" >&2
UDID="$(xcrun simctl create "$NAME" "$TYPE" "$RUNTIME")"
if [ -z "$UDID" ]; then
  echo "FAIL: simctl create printed no UDID" >&2
  exit 1
fi
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b >&2
# Fatal, not `|| true`: a booted device the list cannot show is not a proved simulator. Boot and
# bootstatus still do not prove the app launches, is frontmost, or has settled; that polling is the
# capture script's work and a real run is the only proof.
if ! xcrun simctl list devices | grep "$UDID" >&2; then
  echo "FAIL: the booted simulator $UDID is not in the device list" >&2
  exit 1
fi

if [ -n "$RECORD" ]; then
  RECORD_DIR="$(dirname "$RECORD")"
  mkdir -p "$RECORD_DIR"
  {
    echo "device name: $NAME"
    echo "device type: $TYPE"
    echo "runtime: $RUNTIME"
    echo "selection: $SELECTION"
    echo "udid: $UDID"
  } > "$RECORD"
fi
echo "$UDID"
