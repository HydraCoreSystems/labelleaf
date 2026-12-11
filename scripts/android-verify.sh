#!/usr/bin/env bash
# Verifies a built Android App Bundle: package, versionCode, versionName, not debuggable, permissions,
# production JS with both product ids and no dev mock, and the signature. Exits 1 if anything is off.
# Never prints keystore secrets.
# Usage: android-verify.sh app.aab com.gatheringmoss.labelleaf 1 1.1.0 path/to/bundletool.jar
#
# Never pipe into grep -q or head here: they close the pipe early, and with pipefail that shows up as a
# false failure. Use files or here-strings.
set -euo pipefail
AAB="$1"; WANT_PKG="$2"; WANT_CODE="$3"; WANT_NAME="$4"; BT="$5"
FAIL=0
bt() { java -jar "$BT" "$@"; }
SHA="$(sha256sum "$AAB")"
echo "AAB: $(basename "$AAB")"
echo "size:        $(wc -c < "$AAB") bytes"
echo "sha256:      ${SHA%% *}"

PKG="$(bt dump manifest --bundle "$AAB" --xpath /manifest/@package)"
CODE="$(bt dump manifest --bundle "$AAB" --xpath /manifest/@android:versionCode)"
NAME="$(bt dump manifest --bundle "$AAB" --xpath /manifest/@android:versionName)"
TARGET="$(bt dump manifest --bundle "$AAB" --xpath /manifest/uses-sdk/@android:targetSdkVersion)"
echo "package:     $PKG"; echo "versionCode: $CODE"; echo "versionName: $NAME"; echo "targetSdk:   $TARGET"
[ "$PKG" = "$WANT_PKG" ]   || { echo "FAIL: package is not $WANT_PKG"; FAIL=1; }
[ "$CODE" = "$WANT_CODE" ] || { echo "FAIL: versionCode is not $WANT_CODE"; FAIL=1; }
[ "$NAME" = "$WANT_NAME" ] || { echo "FAIL: versionName is not $WANT_NAME"; FAIL=1; }

DEBUGGABLE="$(bt dump manifest --bundle "$AAB" --xpath /manifest/application/@android:debuggable 2>/dev/null || true)"
if [ "$DEBUGGABLE" = "true" ]; then echo "FAIL: bundle is debuggable"; FAIL=1; else echo "debuggable:  no"; fi

echo "--- permissions"
MANIFEST="$(bt dump manifest --bundle "$AAB")"
PERMS="$(grep -o '<uses-permission[^>]*>' <<< "$MANIFEST" || true)"
NAMES="$(sed -n 's/.*android:name="\([^"]*\)".*/\1/p' <<< "$PERMS")"
sort -u <<< "$NAMES"
grep -qx 'com.android.vending.BILLING' <<< "$NAMES" || { echo "FAIL: the Play billing permission is missing"; FAIL=1; }
for BAD in VIBRATE SYSTEM_ALERT_WINDOW READ_EXTERNAL_STORAGE WRITE_EXTERNAL_STORAGE RECORD_AUDIO CAMERA ACCESS_FINE_LOCATION; do
  if grep -qx "android.permission.$BAD" <<< "$NAMES"; then echo "FAIL: $BAD is present"; FAIL=1; fi
done
if grep -q 'com.google.android.gms.permission.AD_ID' <<< "$NAMES"; then echo "FAIL: advertising ID permission is present"; FAIL=1; fi

echo "--- production JS"
ENTRIES="$(unzip -Z1 "$AAB")"
JS="$(grep -x 'base/assets/index.android.bundle' <<< "$ENTRIES" || true)"
if [ -z "$JS" ]; then echo "FAIL: no JS bundle in base/assets"; FAIL=1; else
  TMP="$(mktemp -d)"
  unzip -p "$AAB" "$JS" > "$TMP/js.bin"
  SIZE="$(wc -c < "$TMP/js.bin")"
  MAGIC="$(od -An -tx1 -N4 "$TMP/js.bin" | tr -d " \n")"
  echo "bundle:      $JS ($SIZE bytes), first bytes $MAGIC"
  [ "$MAGIC" = "c61fbc03" ] || { echo "FAIL: not Hermes bytecode (expected c61fbc03)"; FAIL=1; }
  [ "$SIZE" -gt 500000 ] || { echo "FAIL: JS bundle is suspiciously small"; FAIL=1; }
  for ID in com.gatheringmoss.labelleaf.monthly com.gatheringmoss.labelleaf.annual; do
    if grep -aqF "$ID" "$TMP/js.bin"; then echo "product id:  $ID present"; else echo "FAIL: $ID not found in the bundle"; FAIL=1; fi
  done
  if grep -aqiE "dev[ _]?mock|mockstore" "$TMP/js.bin"; then echo "FAIL: dev mock text found in the bundle"; FAIL=1; else echo "dev mock:    absent"; fi
  if grep -aqF "injectStoreLibrary" "$TMP/js.bin"; then echo "FAIL: injectStoreLibrary found in the bundle"; FAIL=1; else echo "test hook:   injectStoreLibrary absent"; fi
  if grep -aqF "Restore from backup" "$TMP/js.bin"; then echo "FAIL: Restore from backup found in the bundle"; FAIL=1; else echo "backup ui:   Restore from backup absent"; fi
  rm -rf "$TMP"
fi

echo "--- print job module"
# Without it Android cannot tell a cancelled print from a finished one. The release build renames
# classes, so this looks for the module's registered name, which stays as it is.
DEXTMP="$(mktemp -d)"
unzip -q -o "$AAB" 'base/dex/*.dex' -d "$DEXTMP" || true
if grep -arqF 'LabelLeafPrintJob' "$DEXTMP"; then echo "print job:   module present"; else echo "FAIL: the print job module is not in the bundle"; FAIL=1; fi
rm -rf "$DEXTMP"

echo "--- signing"
VOUT="$(jarsigner -verify "$AAB" 2>&1 || true)"
if grep -q "jar verified" <<< "$VOUT"; then echo "signature:   jar verified"; else echo "FAIL: jarsigner did not verify the bundle"; echo "$VOUT"; FAIL=1; fi
CERT="$(keytool -printcert -jarfile "$AAB" 2>/dev/null || true)"
grep -E "Owner:|SHA1:|SHA256:|Valid from:" <<< "$CERT" || true
if grep -q "Android Debug" <<< "$CERT"; then echo "FAIL: signed with the debug key"; FAIL=1; fi

if [ "$FAIL" = 0 ]; then echo "AAB CHECK: PASS"; else echo "AAB CHECK: FAIL"; exit 1; fi
