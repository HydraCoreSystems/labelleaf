# LabelLeaf iOS source readiness

Preparation only. This report covers the Apple side of the exact Android release source at commit
`b31eb15784a7dd947b5071dd1fac50e77981d0f2`, version 1.1.0, iOS build number 2. It records what the source
proves, what it cannot prove, and the one gate that stays **fail closed** until the desk reads App Store
Connect. No build, signature, archive, upload or submission was made for this report.

## The gate that is fail closed

`app.json` holds `ios.buildNumber` `"2"`. Source alone cannot know which iOS build numbers App Store
Connect already holds. A number that is equal to, or lower than, the last one uploaded is rejected by the
store, and guessing it wastes a build slot. So:

1. The build number is not bumped in this source change.
2. `scripts/ios-source-verify.sh` refuses to pass without the number the desk read on App Store Connect,
   and exits 3 when it is not given.
3. With that number, the script passes only when `ios.buildNumber` is higher than it.

Desk step, in order: open App Store Connect, read the highest iOS build number for
`com.gatheringmoss.labelleaf`, then run `scripts/ios-source-verify.sh <that number>`. Bump `ios.buildNumber`
only when the script says the current value is a duplicate or a step back.

## Proved by reading this source

1. Bundle id `com.gatheringmoss.labelleaf`, version 1.1.0, build number 2, `supportsTablet` false, and
   `ITSAppUsesNonExemptEncryption` false in `app.json`.
2. No `ios/` folder in the tree. Expo generates it from `app.json` and the config plugins, so no hand
   edited native project can drift.
3. `.github/workflows/ios-build.yml` is manual only, runs on an Xcode 27 image, checks the Xcode major
   version, refuses a build number that does not match `app.json`, reads the number back from Info.plist,
   and runs the IPA symbol gate before any upload. Upload defaults to false.
4. `scripts/check_ipa_symbols.py` is present, so the symbol gate the workflow calls exists.
5. The same source carries no typed store price: the two product ids are the only store identifiers, and
   every price on the paywall comes from the store answer.
6. The purchase error listener now reports a refused purchase to the screen, and stays silent on a
   cancel. A failed purchase grants nothing.
7. The Android print adapter answers the print system exactly once, honours page ranges, and fails closed.
   iOS printing is unchanged: `expo-print` with the exact size PDF through the system dialog.

## Not proved by this report, and not claimed

1. A launch on an iPhone or in the iOS simulator. The source is not run here.
2. An Xcode build, a codesign, or an archive. No signing material exists in this chat and none was used.
3. An IPA upload, App Store Connect acceptance of the build number, or the App Store review outcome.
4. Apple in app purchase: a real purchase, restore, cancel, or paid use after one day offline.
5. Print on a real sheet from an iPhone or iPad.
6. The app's App Store listing, privacy answers, and age rating. Those are desk work in the console.

## What to run next, by who

| Step | Who | Where |
|---|---|---|
| Read the highest iOS build number | desk | App Store Connect |
| `scripts/ios-source-verify.sh <number>` | desk or CI | this source |
| Test, typecheck, then the iOS workflow with upload off | CI | GitHub Actions |
| iPhone launch, purchase, restore, print | desk | a real phone |
| Listing and privacy answers | desk | App Store Connect |

Nothing in this file changes scope, price, products, or claims. It is a readiness record only.
