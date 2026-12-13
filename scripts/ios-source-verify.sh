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
  grep -Eq 'upload:\s*$' "$WF" && grep -Eq 'default: false' "$WF" || bad "upload does not default to false"
else
  bad "$WF is missing"
fi
[ -f scripts/check_ipa_symbols.py ] && ok "symbol gate script present" || bad "symbol gate script is missing"

echo "--- same source rules that matter before an Apple build"
if grep -rEn '\$\s?[0-9]' src/core/entitlement.ts src/app/paywall.tsx src/ui/copy.ts src/ui/PlanCard.tsx >/dev/null 2>&1; then
  bad "a typed store price was found in source"
else
  ok "no typed store price in source"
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
