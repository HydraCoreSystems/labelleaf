#!/usr/bin/env bash
# iOS SOURCE READINESS CHECK. Preparation only. This script reads the source tree. It does not build,
# sign, archive, upload, submit, or open a console. It needs no keys and no network.
#
# THE BUILD NUMBER IS FAIL CLOSED. Source alone cannot know which build numbers are already on App Store
# Connect, so this script refuses to pass without that number from the desk:
#
#   scripts/ios-source-verify.sh 3      # 3 is the build number the desk read on App Store Connect
#
# Exit codes:
#   0  source checks pass and the configured iOS build number is higher than the store's
#   1  a source check failed, or the configured build number would be a duplicate or a step back
#   2  the arguments were wrong
#   3  FAIL CLOSED: no App Store Connect build number was supplied
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

ASC_BUILD="${1:-}"
FAIL=0
ok() { printf 'ok:    %s\n' "$*"; }
bad() { printf 'FAIL:  %s\n' "$*"; FAIL=1; }

if [ -n "$ASC_BUILD" ] && ! printf '%s' "$ASC_BUILD" | grep -Eqx '[0-9]+'; then
  echo "usage: $0 [build number currently on App Store Connect]" >&2
  exit 2
fi

echo "--- app.json, Apple side"
BUNDLE_ID="$(node -p 'require("./app.json").expo.ios.bundleIdentifier')"
VERSION="$(node -p 'require("./app.json").expo.version')"
CONFIGURED_BUILD="$(node -p 'require("./app.json").expo.ios.buildNumber')"
ENCRYPTION="$(node -p 'String(require("./app.json").expo.ios.infoPlist.ITSAppUsesNonExemptEncryption)')"
TABLET="$(node -p 'String(require("./app.json").expo.ios.supportsTablet)')"
echo "bundle id:   $BUNDLE_ID"
echo "version:     $VERSION"
echo "buildNumber: $CONFIGURED_BUILD"

[ "$BUNDLE_ID" = "com.gatheringmoss.labelleaf" ] || bad "bundle id is not com.gatheringmoss.labelleaf"
[ "$VERSION" = "1.1.0" ] || bad "version is not 1.1.0"
[ "$ENCRYPTION" = "false" ] || bad "ITSAppUsesNonExemptEncryption must be false"
[ "$TABLET" = "false" ] || bad "supportsTablet must be false for this release"

if printf '%s' "$CONFIGURED_BUILD" | grep -Eqx '[0-9]+'; then
  ok "buildNumber is a whole number"
else
  bad "ios.buildNumber is not a whole number of digits"
fi

echo "--- native folders are generated, never hand edited"
if [ -d ios ]; then
  bad "an ios/ folder is present in the tree; Expo generates it, it must not be committed"
else
  ok "no ios/ folder in the tree (continuous native generation)"
fi

echo "--- workflow shape"
WF=".github/workflows/ios-build.yml"
if [ -f "$WF" ]; then
  ok "workflow present"
  grep -q 'workflow_dispatch:' "$WF" || bad "workflow is not manual only"
  grep -q 'expo-modules-jsi needs Xcode 27 or newer' "$WF" || bad "the Xcode 27 gate is missing"
  grep -q 'does not match ios.buildNumber' "$WF" || bad "the build number match gate is missing"
  grep -q 'check_ipa_symbols.py' "$WF" || bad "the IPA symbol gate is missing"
  grep -q 'Print CFBundleExecutable' "$WF" || bad "the finished IPA executable is not bound to its plist"
  grep -q 'ios-device-family.ts' "$WF" || bad "the finished IPA device family is not checked"
  grep -Eq 'upload:\s*$' "$WF" && grep -Eq 'default: false' "$WF" || bad "upload does not default to false"
  # The store build number is an input, never a written down fact.
  grep -q 'store_build_number:' "$WF" || bad "the workflow does not ask for the store build number"
  STORE_INPUT="$(awk '/store_build_number:/{f=1} f{print} f&&/type:/{exit}' "$WF")"
  case "$STORE_INPUT" in
    *"required: true"*) ok "the store build number input is required" ;;
    *) bad "the store build number input is not required" ;;
  esac
  # The source check runs before prebuild, and so do the tests.
  VERIFY_LINE="$(awk '/ios-source-verify.sh/ {print NR; exit}' "$WF")"
  PREBUILD_LINE="$(awk '/expo prebuild --platform ios/ {print NR; exit}' "$WF")"
  TESTS_LINE="$(awk '/run-test-gate.sh/ {print NR; exit}' "$WF")"
  if [ -n "$VERIFY_LINE" ] && [ -n "$PREBUILD_LINE" ] && [ "$VERIFY_LINE" -lt "$PREBUILD_LINE" ]; then
    ok "the source check runs before prebuild (line $VERIFY_LINE, prebuild at $PREBUILD_LINE)"
  else
    bad "the source check does not run before prebuild"
  fi
  if [ -n "$TESTS_LINE" ] && [ -n "$PREBUILD_LINE" ] && [ "$TESTS_LINE" -lt "$PREBUILD_LINE" ]; then
    ok "the tests run before prebuild (line $TESTS_LINE)"
  else
    bad "the tests do not run before prebuild"
  fi
  # Signing belongs on the app configurations, not on the global command line.
  # grep exit 2 is a read error, never a clean absence.
  PROFILE_GREP=0
  grep -q 'PROVISIONING_PROFILE_SPECIFIER' "$WF" || PROFILE_GREP=$?
  if [ "$PROFILE_GREP" = 0 ]; then
    bad "the workflow still carries a profile specifier on a command line"
  elif [ "$PROFILE_GREP" = 1 ]; then
    ok "no profile specifier on any command line in the workflow"
  else
    bad "the workflow could not be read for the profile specifier check (grep exit $PROFILE_GREP)"
  fi
  # The tests gate is an executable script, so a failing typecheck or test fails the step.
  grep -q 'run-test-gate.sh' "$WF" && ok "the tests gate script runs before prebuild" \
    || bad "the tests gate script is not called"
  grep -q 'ios-signing-scope.ts' "$WF" && ok "signing is scoped to the app configurations" \
    || bad "the signing scope step is missing"
  grep -q 'ipa-bundle-gate.ts' "$WF" && ok "the embedded bundle gate runs" || bad "the embedded bundle gate is missing"
  grep -q 'LabelLeaf.ipa' "$WF" && grep -q 'if-no-files-found: error' "$WF" \
    && ok "the exact IPA is saved as an artifact" || bad "the IPA artifact step is missing"
else
  bad "$WF is missing"
fi
[ -f scripts/check_ipa_symbols.py ] && ok "symbol gate script present" || bad "symbol gate script is missing"
[ -f scripts/ios-signing-scope.ts ] && ok "signing scope script present" || bad "signing scope script is missing"
[ -f scripts/ipa-bundle-gate.ts ] && ok "bundle gate script present" || bad "bundle gate script is missing"
[ -f scripts/screenshot-gate.ts ] && ok "screenshot gate script present" || bad "screenshot gate script is missing"
[ -f scripts/run-test-gate.sh ] && ok "tests gate script present" || bad "tests gate script is missing"
[ -f scripts/ios-device-family.ts ] && ok "device family script present" || bad "device family script is missing"

SF=".github/workflows/ios-simulator-screenshots.yml"
if [ -f "$SF" ]; then
  ok "simulator screenshot workflow present"
  grep -q 'workflow_dispatch:' "$SF" || bad "the screenshot workflow is not manual only"
  grep -q 'ios-simulator-boot.sh' "$SF" || bad "the screenshot workflow does not create a fresh simulator"
  grep -q 'screenshot-gate.ts' "$SF" || bad "the screenshot gate does not run"
  grep -q 'ipa-bundle-gate.ts' "$SF" || bad "the screenshot workflow does not gate the bundle before install"
  grep -q 'ios-device-family.ts' "$SF" || bad "the screenshot workflow does not prove iPhone only"
  grep -q '04-paywall-scrolled' "$SF" || bad "the scrolled paywall capture is not required"
  grep -q 'meta/fb/idb' "$SF" || bad "the screenshot workflow does not install the swipe tool"
  BUILD_INPUT="$(awk '/build_number:/{f=1} f{print} f&&/type:/{exit}' "$SF")"
  case "$BUILD_INPUT" in
    *"default:"*) bad "the screenshot workflow carries a stale build number default" ;;
    *"required: true"*) ok "the screenshot build number is required with no default" ;;
    *) bad "the screenshot build number input is not required" ;;
  esac
else
  bad "$SF is missing"
fi
[ -f scripts/ios-simulator-boot.sh ] && ok "simulator boot script present" || bad "simulator boot script is missing"
[ -f scripts/ios-simulator-shots.sh ] && ok "screenshot capture script present" || bad "screenshot capture script is missing"

echo "--- same source rules that matter before an Apple build"
# Every named file must exist and be readable first, and grep exit 2 (missing or unreadable)
# fails closed. A rename can never turn this gate vacuous and green. The awk assignments above
# were checked the same way: an empty input block or line number lands in a bad branch, never ok.
PRICE_FILES="src/core/entitlement.ts src/app/paywall.tsx src/ui/copy.ts src/ui/PlanCard.tsx"
PRICE_MISSING=0
for PRICE_FILE in $PRICE_FILES; do
  if [ ! -f "$PRICE_FILE" ] || [ ! -r "$PRICE_FILE" ]; then
    bad "$PRICE_FILE is missing or unreadable, so the typed store price check cannot run"
    PRICE_MISSING=1
  fi
done
if [ "$PRICE_MISSING" = 0 ]; then
  PRICE_GREP=0
  grep -rEn '\$\s?[0-9]' $PRICE_FILES >/dev/null 2>&1 || PRICE_GREP=$?
  if [ "$PRICE_GREP" = 0 ]; then
    bad "a typed store price was found in source"
  elif [ "$PRICE_GREP" = 1 ]; then
    ok "no typed store price in source"
  else
    bad "the typed store price check could not read its files (grep exit $PRICE_GREP)"
  fi
fi
grep -q '"expo-iap"' package.json && ok "store library is a handled dependency" || bad "expo-iap is not in package.json"

echo "--- build number gate, fail closed"
if [ -z "$ASC_BUILD" ]; then
  echo
  echo "BUILD NUMBER: FAIL CLOSED. No App Store Connect build number was supplied."
  echo "The desk must read the current iOS build number on App Store Connect, then run:"
  echo "  scripts/ios-source-verify.sh <that number>"
  [ "$FAIL" = 0 ] || echo "Source checks above FAILED as well."
  exit 3
fi

if [ "$CONFIGURED_BUILD" -gt "$ASC_BUILD" ]; then
  ok "configured buildNumber $CONFIGURED_BUILD is higher than the store's $ASC_BUILD"
else
  bad "configured buildNumber $CONFIGURED_BUILD is not higher than the store's $ASC_BUILD; a new build needs a deliberate bump in app.json"
fi

if [ "$FAIL" = 0 ]; then
  echo "IOS SOURCE CHECK: PASS for this build number"
else
  echo "IOS SOURCE CHECK: FAIL"
  exit 1
fi
