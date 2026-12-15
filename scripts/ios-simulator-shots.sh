#!/usr/bin/env bash
# Takes the truthful screenshots of a Release simulator build on one booted iPhone simulator.
#
# Usage: ios-simulator-shots.sh path/to/LabelLeaf.app <simulator UDID> [output folder]
#
# Five captures, in order: 01-first-launch, 02-settings (top, unscrolled), 02b-settings-plan
# (Settings scrolled to the plan card, its own capture because that card is fourth and below the
# fold), 03-paywall-top, 04-paywall-scrolled.
#
# The application is installed fresh, so the first capture is a real first launch with no saved state.
# The other screens are reached through the app's own routes (labelleaf://settings, labelleaf://paywall),
# the same ones a person taps. Nothing here injects a product, a price, an entitlement or sample data,
# and there is no app test hook: polling the accessibility tree and swiping are machinery only.
#
# No fixed sleep decides a screen is ready. Each screen is polled with a bound through the gate's own
# parser (scripts/screenshot-gate.ts --check-a11y), and it counts as settled only when the named rule
# passes on framed words inside the screen and two dumps a poll apart carry the same visible identity.
# The paywall rule holds the explicit either or, the store failure words or real plan words from a
# real store answer, so a spinner or a missing plan note never settles and the bound fails closed with
# a plain message. On a simulator no store is expected to answer, but nothing here claims the store
# failure card was captured until the gate has required it on a real capture. A scrolled screen is
# reached by bounded swipes, sized from the dump's own screen in points, so a smaller fallback iPhone
# is swiped inside its own screen and kept swiping until the plan card is framed inside it.
#
# Each capture is dump, PNG, dump: the accessibility tree right before and right after the picture
# (`<name>.a11y.txt`, `<name>.a11y-after.txt`), and the gate requires the same visible identity in
# both, screen frame included. That catches a change that stays for the second dump. It cannot
# catch a picture only overlay present for the PNG and gone by the second dump, and nothing here
# claims it can: with no OCR, a person looking at the real captures stays a named residual.
# simctl cannot tap or swipe or dump the tree, so both idb tools are required and their version
# commands are fatal here, not echoes. The exact versions land in idb-versions.txt beside the
# captures. idb stays unpinned and its whole tap trusted, and the companion version, dump shape,
# swipe behavior, and Xcode 27 behavior stay unproved until a real runner; the tap and formula lines
# matching current guidance prove the formula name, not the runner. Running in launchctl is checked,
# but it does not prove frontmost; the framed words are the identity proof this script can offer, and
# navigation stack and modal accessibility behavior stay residuals until a real dump.
#
# Test seam, timing only: LABELLEAF_SHOTS_POLL_ATTEMPTS and LABELLEAF_SHOTS_POLL_SLEEP may shorten the
# bound and the pause in stub tests. They change no command, no rule, and no capture.
set -euo pipefail

APP="${1:-}"
UDID="${2:-}"
OUT="${3:-docs/proof/ios-simulator}"
BUNDLE_ID="com.gatheringmoss.labelleaf"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
GATE="$SCRIPT_DIR/screenshot-gate.ts"
POLL_SLEEP="${LABELLEAF_SHOTS_POLL_SLEEP:-1}"

if [ -z "$APP" ] || [ -z "$UDID" ]; then
  echo "usage: $0 path/to/LabelLeaf.app <simulator UDID> [output folder]" >&2
  exit 2
fi
[ -d "$APP" ] || { echo "FAIL: no app bundle at $APP" >&2; exit 2; }
[ -f "$GATE" ] || { echo "FAIL CLOSED: no screenshot gate at $GATE, so no screen can be polled or identified." >&2; exit 1; }
case "${LABELLEAF_SHOTS_POLL_ATTEMPTS:-}" in
  ""|*[!0-9]*) [ -z "${LABELLEAF_SHOTS_POLL_ATTEMPTS:-}" ] || { echo "FAIL CLOSED: LABELLEAF_SHOTS_POLL_ATTEMPTS is not a plain count." >&2; exit 1; } ;;
esac
case "$POLL_SLEEP" in
  *[!0-9.]*|""|.*|*.*.*) echo "FAIL CLOSED: LABELLEAF_SHOTS_POLL_SLEEP is not a plain number of seconds." >&2; exit 1 ;;
esac

if ! command -v idb >/dev/null 2>&1; then
  echo "FAIL CLOSED: idb is not installed, and simctl cannot swipe or dump the accessibility tree." >&2
  echo "The screenshot workflow installs idb and idb_companion before the build. Do not continue without them." >&2
  exit 1
fi
if ! command -v idb_companion >/dev/null 2>&1; then
  echo "FAIL CLOSED: idb_companion is not installed, so idb cannot reach this simulator." >&2
  exit 1
fi
if ! command -v npx >/dev/null 2>&1; then
  echo "FAIL CLOSED: npx is not installed, so the gate parser cannot poll the screens." >&2
  exit 1
fi
if ! IDB_VERSION="$(idb --version 2>&1)"; then
  echo "FAIL CLOSED: idb --version failed, so the installed idb is not proved." >&2
  echo "$IDB_VERSION" >&2
  exit 1
fi
if ! COMPANION_VERSION="$(idb_companion --version 2>&1)"; then
  echo "FAIL CLOSED: idb_companion --version failed, so the installed companion is not proved." >&2
  echo "$COMPANION_VERSION" >&2
  exit 1
fi
[ -n "$IDB_VERSION" ] && [ -n "$COMPANION_VERSION" ] || { echo "FAIL CLOSED: an idb version command printed nothing." >&2; exit 1; }

mkdir -p "$OUT"
{
  echo "idb: $IDB_VERSION"
  echo "idb_companion: $COMPANION_VERSION"
  echo "simulator UDID: $UDID"
  echo "idb is unpinned and its whole tap is trusted. These are the exact versions this run installed."
} > "$OUT/idb-versions.txt"
cat "$OUT/idb-versions.txt"

gate() {
  npx tsx "$GATE" "$@"
}

dump() {
  idb ui describe-all --udid "$UDID" > "$1"
}

attempts_for() {
  if [ -n "${LABELLEAF_SHOTS_POLL_ATTEMPTS:-}" ]; then
    echo "$LABELLEAF_SHOTS_POLL_ATTEMPTS"
  else
    echo "$1"
  fi
}

# Bounded polling for one named screen. Settled means the gate rule passes on framed words inside
# the screen and the next dump carries the same visible identity. Returns nonzero at the bound.
poll_for() {
  local name="$1" limit n=1 first="" second=""
  local poll="$OUT/.poll-$name.a11y.txt"
  limit="$(attempts_for "$2")"
  while [ "$n" -le "$limit" ]; do
    if dump "$poll" 2>/dev/null && gate --check-a11y "$name" "$poll" > "$OUT/.poll-$name.txt" 2>&1; then
      if first="$(gate --identity "$poll" 2>/dev/null)"; then
        sleep "$POLL_SLEEP"
        if dump "$poll" 2>/dev/null && gate --check-a11y "$name" "$poll" > "$OUT/.poll-$name.txt" 2>&1; then
          if second="$(gate --identity "$poll" 2>/dev/null)" && [ "$first" = "$second" ]; then
            echo "settled: $name on poll $n of $limit"
            return 0
          fi
        fi
      fi
    fi
    n=$((n + 1))
    sleep "$POLL_SLEEP"
  done
  return 1
}

wait_for() {
  local name="$1" limit
  limit="$(attempts_for "$2")"
  if ! poll_for "$name" "$2"; then
    echo "FAIL CLOSED: $3 did not settle as $name after $limit bounded polls. No capture was taken of an unsettled screen. Last check:" >&2
    cat "$OUT/.poll-$name.txt" >&2 2>/dev/null || echo "no readable accessibility dump" >&2
    exit 1
  fi
}

# One swipe up, sized from the screen in points in a real dump, never from a guessed phone.
swipe_up() {
  local size coords
  if ! size="$(gate --screen-size "$1")"; then
    echo "FAIL CLOSED: the dump at $1 holds no screen size, so no swipe can be sized to this iPhone." >&2
    exit 1
  fi
  coords="$(echo "$size" | awk '{ printf "%d %d %d %d", $1 / 2, $2 * 0.78, $1 / 2, $2 * 0.30 }')"
  echo "swipe: screen $size points, finger $coords"
  # Points, not pixels: a finger moving up the screen. The four numbers are four arguments on purpose.
  # shellcheck disable=SC2086
  idb ui swipe --udid "$UDID" $coords --duration 0.4
}

scroll_until() {
  local name="$1" swipe=1
  while [ "$swipe" -le 6 ]; do
    swipe_up "$2"
    if poll_for "$name" 6; then
      echo "scrolled: $name framed inside the screen after $swipe swipe or swipes"
      return 0
    fi
    swipe=$((swipe + 1))
  done
  echo "FAIL CLOSED: $3 did not come into the screen as $name after 6 bounded swipes. Last check:" >&2
  cat "$OUT/.poll-$name.txt" >&2 2>/dev/null || echo "no readable accessibility dump" >&2
  exit 1
}

alive() {
  # Capture the whole list first. grep -q closes the pipe at the first match, a long
  # launchctl list then dies on SIGPIPE, and pipefail reads a running app as not running.
  local listing
  listing="$(xcrun simctl spawn "$UDID" launchctl list 2>/dev/null || true)"
  case "$listing" in
    *"$BUNDLE_ID"*)
      echo "running: $BUNDLE_ID (running is not frontmost; the framed words carry the identity)"
      ;;
    *)
      echo "FAIL: $BUNDLE_ID is not running on the simulator" >&2
      exit 1
      ;;
  esac
}

# Dump, PNG, dump, with nothing between them. The gate requires one visible identity across the PNG.
capture() {
  dump "$OUT/$1.a11y.txt"
  xcrun simctl io "$UDID" screenshot "$OUT/$1.png" >/dev/null
  dump "$OUT/$1.a11y-after.txt"
  # Each size is its own assignment under errexit, never a substitution inside echo, where a
  # missing file would leave echo to decide the status.
  local png_bytes before_bytes after_bytes
  png_bytes="$(wc -c < "$OUT/$1.png" | tr -d ' ')"
  before_bytes="$(wc -c < "$OUT/$1.a11y.txt" | tr -d ' ')"
  after_bytes="$(wc -c < "$OUT/$1.a11y-after.txt" | tr -d ' ')"
  echo "shot: $OUT/$1.png ($png_bytes bytes), dumps $before_bytes and $after_bytes bytes"
}

echo "--- install fresh"
xcrun simctl uninstall "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
xcrun simctl install "$UDID" "$APP"

echo "--- first launch"
xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
xcrun simctl launch "$UDID" "$BUNDLE_ID" >/dev/null
wait_for 01-first-launch 60 "the first launch"
alive
capture 01-first-launch

echo "--- settings top, through the app route"
xcrun simctl openurl "$UDID" "labelleaf://settings"
wait_for 02-settings 30 "the top of Settings"
alive
capture 02-settings

echo "--- settings scrolled to the plan card"
scroll_until 02b-settings-plan "$OUT/02-settings.a11y.txt" "the Settings plan card"
alive
capture 02b-settings-plan

echo "--- paywall, through the app route, store failure or a real store plan"
xcrun simctl openurl "$UDID" "labelleaf://paywall"
wait_for 03-paywall-top 60 "the paywall with its store failure card or a real store plan"
alive
capture 03-paywall-top

echo "--- paywall, scrolled past the first screen"
scroll_until 04-paywall-scrolled "$OUT/03-paywall-top.a11y.txt" "the scrolled paywall"
alive
capture 04-paywall-scrolled

rm -f "$OUT"/.poll-*

echo "--- manual steps this script cannot do"
echo "a real App Store purchase, restore, cancel, and paid use after one day offline"
echo "print on a real iPhone to a measured Avery sheet"

echo "SHOTS: captured 5 screens, each dump PNG dump, on $UDID"
