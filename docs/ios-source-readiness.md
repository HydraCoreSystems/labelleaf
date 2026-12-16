# LabelLeaf iOS source readiness

Preparation only. This report covers the exact Apple release source at commit
`57d21db9f17f4c39ff441f2bac105a56e9815a0e`, version 1.1.0, Android versionCode 4, iOS build number 2,
bundle and package `com.gatheringmoss.labelleaf`, plus the machinery, test, and readiness record
changes made on top of it. It records what the source shows, what it cannot prove, and the one gate
that stays **fail closed** until the desk reads App Store Connect. No build, signature, archive,
workflow dispatch, upload, or submission was made in the repair19 work that last updated this
report, and nothing here is submission ready.

The first real build run, taken as written and not rechecked here: GitHub run 49463892395 on
December 14, 2026, branch labelleaf-vc4 at `7b9541c2aec36732274d71c9345630528273994d`, store
build number 1, build number 2, upload off. It failed closed at the step that scopes manual
signing to the app target configurations only, in substance: configuration Debug carries a
conditional signing key CODE_SIGN_IDENTITY[...], refusing to edit. No IPA was produced. That
failure named a Debug configuration and the conditional key; it did not by itself prove the
rest of the real generated project shape, and no archive, codesign, simulator, phone, printer,
purchase, restore, or review followed from it. Repair15 handles the one standard generated
form named under signing below, in source and fixtures only.

The second real build run, taken as written and not rechecked here: GitHub run 49492310126 on
December 15, 2026, branch labelleaf-vc4 at `96be1b63633bbf5d2c337b6572320dc778eec36a`, store
build number 1, build number 2, upload off. Archive passed in 13 minutes 36 seconds, the IPA
export and the identity and bundle asserts passed, and the symbol gate then ran 58 minutes 22
seconds with no symbol output shown until the 75 minute job timeout cancelled the job. Hash,
IPA assert, artifact save, upload, and failure logs were all skipped, there were no artifacts,
and no IPA survived to audit. What the runner was doing minute by minute is not proved by that
log and is not claimed here. What repair16 proved from the code is narrower and enough: the
stub flow scan re-joined a wrapped symbols list and re-scanned it from its first character, one
Python function call per character, on every continuation line, so a list cost its lines times
its length, measured at 1,346,850, 5,371,017, and 21,387,350 characters handed to the scanner
for synthetic tapi lists of 500, 1000, and 2000 symbols; and plain print into a pipe is block
buffered, which alone can hide progress until a check ends. Repair16 reads each value once under
the same grammar and refusals, flushes progress, bounds every tool at 180 seconds and the whole
check at 20 minutes inside a 25 minute step so expiry fails closed with a report, keeps the
exact ungated IPA, marked and hashed, for diagnosis before the gate, and leaves upload gated on
success, the CLEAR report line, and the hash file re-run. Repair17, from the repair16 audits:
the overall deadline was only read before files, binaries, stubs, and tools, so a final tool
that crossed it with valid output could still clear. Every tool timeout is now capped at the
time remaining and no tool launches with none remaining, the deadline is read again after every
tool returns, after extraction, after each file, binary, and stub phase, and immediately before
CLEAR and before any success return, and a failure report carries no CLEAR line. An invalid
deadline spelling writes its failure report where the report path is known. The hash step re-runs
the ungated hash against the IPA present after the gate, so bytes mutated between the ungated
save and the hash fail, and upload requires exactly one result line, CLEAR, with no FAIL and no
UNRESOLVED in the report. Whether the gate now clears a real
artifact, and what the real SDK stub shapes are, stays unproved until a run does it.

The third real build run, taken from the desk diagnosis as written, with its collected symbol
report read here: GitHub run 49543634318 on December 15, 2026, branch labelleaf-vc4 at
`7e8a4dda2a7bcd3c4c7d5d816694ed5f1c156889` (repair18), store build number 1, build number 2,
upload off. Archive, export, identity, and bundle passed, the ungated IPA was kept for diagnosis
only, and the symbol gate finished in about a minute with a complete report and failed
UNRESOLVED (5485). It read 752 SDK text stubs and loaded 9,921 exported symbols, and every
unresolved entry names a system library, none a shipped binary: libswiftCore 1,907, Foundation
729, libSystem 584, UIKit 427, libobjc 424, and 35 more, with _objc_msgSend, _strlen,
_swift_once, and _OBJC_CLASS_$_NSString among them. No iOS build links without those, and this
one linked, so the stub parser missed most of the real SDK; the app is not implicated. The
checker printed no census, so which stub shape it missed is not in evidence, and repair19
guesses none. It adds a stub census to the report before any verdict, a sentinel self test that
fails a parser miss as an SDK parser failure naming the census instead of as unresolved app
symbols, and two strict shapes the next census can confirm or rule out: a versioned arm64-ios
placement carrying only a numeric version, and block sequence lists. File level placement is
still never inherited, because tapi's own reader does not inherit it. Whether the real Xcode
27.2 stubs use either shape, another, or a combination stays unproved until a run's census
shows it.

Desk facts of December 14, 2026, taken as written and not rechecked here: Android build 4 is live on
Google Play. App Store Connect holds version 1.1.0 as REJECTED with only iOS build 1. Source build 2 was
built later, failed its IPA audit on iPhone print copies, and was never uploaded, so source now
carries build 3 and no repaired build shares a number with that exact IPA. The Apple record of
November 23, 2026 asked where the purchases live and asked for a physical
device hardware demonstration video. The video is Phil's work on real hardware. Nothing here claims that
video exists, and no step in this source can produce it.

## The gate that is fail closed

`app.json` holds `ios.buildNumber` `"3"`. Source alone cannot know which iOS build numbers App Store
Connect holds, so no number is written into this repository as permanent truth:

1. The build number was bumped once, from 2 to 3, because the exact build 2 IPA failed its audit
   and was never uploaded. No other number is assumed here.
2. `.github/workflows/ios-build.yml` takes a required input, `store_build_number`, and runs
   `scripts/ios-source-verify.sh <that number>` before prebuild. Its `build_number` input is also
   required with no default, the same as the screenshot workflow, and must match `ios.buildNumber`,
   so no stale number waits to confuse a later run. A run without the desk's number, or with a source
   number that is not higher, stops before anything is built.
3. `scripts/ios-source-verify.sh` still refuses to pass on its own and exits 3 without that number.

Desk step, in order: open App Store Connect, read the highest iOS build number for
`com.gatheringmoss.labelleaf`, then start the workflow with that number, or run
`scripts/ios-source-verify.sh <that number>` by hand. Bump `ios.buildNumber` only when the script says
the current value is a duplicate or a step back.

## The build workflow, and what it now makes auditable

`.github/workflows/ios-build.yml` is manual only, upload off by default, and one job is written to
produce one auditable artifact set. Whether a real runner does so is unproved, below.

1. The Xcode floor stays: the image must offer a plain release Xcode 27 or newer. The search pipeline
   may find nothing without ending the step early, so the plain no stable Xcode message is reachable,
   and an empty result still fails closed there. The screenshot workflow carries the same shape.
   No iOS workflow or script pipes into an early closing reader under pipefail: the Xcode version
   is read whole into its own assignment and its first line taken in shell, and the capture
   script captures the whole launchctl list before matching it, so a producer that writes again
   after a pause can never die on SIGPIPE and exit 141 or read a running app as absent. The
   remaining pipelines consume their whole input (tail, sort, ordinary grep, grep -c, wc, tr,
   sed, and awk with no early exit on a pipe) or read a file. Delayed producer fixtures execute
   the exact Xcode steps and the exact alive function.
   No iOS workflow or script pipes into an early closing reader under pipefail: the Xcode version
   is read whole into its own assignment and its first line taken in shell, and the capture
   script captures the whole launchctl list before matching it, so a producer that writes again
   after a pause can never die on SIGPIPE and exit 141 or read a running app as absent. The
   remaining pipelines consume their whole input (tail, sort, ordinary grep, grep -c, wc, tr,
   sed, and awk with no early exit on a pipe) or read a file. Delayed producer fixtures execute
   the exact Xcode steps and the exact alive function.
   No iOS workflow or script pipes into an early closing reader under pipefail: the Xcode version
   is read whole into its own assignment and its first line taken in shell, and the capture
   script captures the whole launchctl list before matching it, so a producer that writes again
   after a pause can never die on SIGPIPE and exit 141 or read a running app as absent. The
   remaining pipelines consume their whole input (tail, sort, ordinary grep, grep -c, wc, tr,
   sed, and awk with no early exit on a pipe) or read a file. Delayed producer fixtures execute
   the exact Xcode steps and the exact alive function.
2. The store build number and the source are gated before prebuild.
3. Each Expo package version read is its own assignment whose failure fails the step, never a
   substitution inside `printf`. React Native and `expo-modules-core` are asserted against pinned
   expectations. Every other package the block lists is labeled report only in the output itself, and
   the `expo install --check` block stays labeled intentional and report only, with its exit code
   recorded.
4. `scripts/run-test-gate.sh` runs the typecheck and the full test suite before prebuild. As called by
   the workflows it always runs the real `npx tsc --noEmit` and `npx vitest run`: `TYPECHECK_CMD` and
   `TEST_CMD` are unset unread, so no environment value can replace either command. Flagged test seam,
   plainly: the machinery test stubs `npx` itself through a temporary folder at the front of `PATH`;
   the workflows pass no test only argument and set no such `PATH`. Each command is its own pipeline to
   `tee` under pipefail with its status recorded, so a failing typecheck or a failing test fails the
   step, and a later `echo` cannot hide either. The raw output goes to the run log, the step summary,
   and `report/typecheck.txt` and `report/tests.txt`. Summary, step summary, and gate file write
   failures after the two commands are all fatal.
   Machinery tests state 180 second test timeouts and 60 second spawn bounds, so the tightest
   wall clock in the gate is no 20 second stub bound; a hung stub still fails, and a busy runner
   stays unproved.
5. Signing is scoped. The `xcodebuild archive` line is free of the four scoped signing settings: no
   profile, no signing style, no team, and no identity. The one signing related flag on that line is
   `OTHER_CODE_SIGN_FLAGS`, naming the temporary keychain, and the comment above the line says exactly
   that. After prebuild, `scripts/ios-signing-scope.ts` writes the profile, the manual style, the
   distribution identity, and the team into the two app build configurations that carry
   `com.gatheringmoss.labelleaf`, four keys, and removes those four keys from every other
   configuration. It parses signing keys quoted as Xcode writes them or unquoted, with one bracket
   condition or several, reading the actual bracket conditions, and fails closed, without
   writing, on every conditional watched key apart from the one generated identity form below,
   in any block, any duplicate signing key, current or legacy, a duplicated recognized
   generated conditional identity included, in any configuration block, app, test,
   package, or project level, a duplicate block id, a nested, unterminated, or nonstandard block
   closing, a configuration block it cannot see, a trailing comment hiding a key (a comment after
   the semicolon is parsed and stripped, and a guarded looking line the parser cannot parse is
   refused), a second XCBuildConfiguration section, a configuration block outside the one
   section in any isa spelling, any line naming XCBuildConfiguration in decoded comment blanked code
   that is not a parsed block's isa line (the markers are comments, and the isa line itself
   reads with a trailing comment or tight spacing, so neither hides a block), any line inside
   the section but outside a parsed block naming a watched key, a duplicate or conditional bundle identifier, a duplicate configuration name, a
   conditional or duplicate CODE_SIGNING_ALLOWED or CODE_SIGNING_REQUIRED or either set to
   anything but YES on an app configuration, a profile value carrying a semicolon, a brace, a
   quote, a backslash, a control character, a comment marker, or build setting variable syntax
   such as $(PRODUCT_NAME), a team id that is not exactly ten
   alphanumerics, and anything other than exactly one Debug and one Release app configuration. The
   edited text is read back with the same parser and the full pre edit checks are rerun on it
   with no conditional allowance, dictionary binding, conditional and duplicate keys, identity,
   switches, and unparseable or unplaceable lines included, and the readback proves explicitly
   that no conditional watched key survives anywhere, no legacy profile survives, only the app
   configurations carry signing keys, and the app values are exact. Exactly one parsed buildSettings dictionary is required per
   configuration: a missing, renamed, compact, or second dictionary, any other line whose key is
   buildSettings or that names it unplaced in code, a quoted or escaped dictionary key included
   (the word inside a quoted value is string text and no anchor), an escaped bundle identifier or
   signing switch value, a second baseConfigurationReference, any direct key stated twice on one
   side of the dictionary, watched or not, bracket condition spacing and condition order
   normalized so a spaced conditional duplicate is a duplicate, and a watched identity, switch, or signing
   line outside that dictionary or nested in a list or dictionary inside it each fail closed.
   Identity, switches, and signing keys are read, edited, and read back only as direct lines inside
   it, the name and base configuration reference only as direct lines outside it, and a missing key
   is inserted immediately before its parsed closing line.
   The old `PROVISIONING_PROFILE` disposition is stated once and applied the same in every block: one
   plain line is cleared, meaning removed, from an app, test, package, or project level configuration
   alike, and the count removed is named in the result and the report. That removal is not fail closed
   and is never claimed as fail closed. A conditional `PROVISIONING_PROFILE`, or that key more than
   once in any one block, does fail closed.
   The one generated conditional identity disposition, repair15, stated once. Standard Xcode
   and Expo generated projects commonly carry a quoted project level line such as
   `"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone Developer";` in Debug and Release
   configurations with no `PRODUCT_BUNDLE_IDENTIFIER`, and an app configuration may carry that
   exact generated conditional. The parser recognizes only a single direct buildSettings line
   for `CODE_SIGN_IDENTITY` with raw bracket content exactly `sdk=iphoneos*`, no whitespace
   or comment normalization of any kind, so spaces around tokens, split tokens, tabs, a
   nonbreaking space, a form feed, and a comment inside the condition all refuse, quoted or
   unquoted as the parser already allows, with a plain parseable value carrying no escape, no
   C0, delete, or C1 control character (U+0080 through U+009F included), and no dollar at
   all, so no build setting variable syntax in any spelling. That line is allowed only where
   the explicit configuration name is Debug or Release and the block carries exactly the
   requested bundle id, or carries no bundle id and is proved project level from the pbxproj
   itself. No bundle alone is never that proof: when the allowance is needed, the one plain
   top level rootObject must name the one PBXProject object, and that project must resolve
   through its one buildConfigurationList to one XCConfigurationList whose
   buildConfigurations ids name that block. That proof parses the whole comment blanked file
   as an old style plist and accounts for every object in the one objects dictionary,
   sections included because sections are only comments, with escapes decoded, a key twice
   in any one dictionary refused, keys and isa values judged in context, and ordinary quoted
   values, shell script text, comments, and compact build files left ordinary, the stated scan
   exceptions aside: XCBuildConfiguration in decoded comment blanked code on any line but a parsed
   configuration block isa line refuses, a line inside the configuration section but outside a
   parsed block naming a watched key refuses, and spaced old style plist data refuses in the
   whole parse. Only configuration blocks are forced into the one section. Section markers are
   comments, so in a proof run a plain top level rootObject, or a plain PBXProject, native,
   aggregate, or legacy target, XCConfigurationList, or ordinary object standing between those
   markers as a direct entry where the whole plist places it, is judged under the same graph and
   line rules as the same entry elsewhere, the scan exceptions just stated aside; its section
   position alone neither hides it nor refuses it, and no unambiguous placement is false failed
   for standing there. A duplicate, sharing, compact, quoted, escaped, conditional, nested, or
   stray ownership object or key between the markers is still an object or key in code and fails
   under those same rules. Every object holds a plain 24 hex id stated once and one plain isa,
   the isa and ownership keys stand only as direct entries of an object and rootObject only at
   the top level, ownership ids and keys stand plain, unquoted and unescaped, and the
   configuration objects in the whole file are exactly the parsed blocks. Indentation
   restrictions are exactly these, no wider than the parser. Every run: a configuration block
   header, exactly two tabs; its closing, exactly two tabs and }; with nothing else on the
   comment blanked line, so trailing whitespace or a trailing comment there refuses; and its one
   buildSettings closing, exactly three tabs or two or more ordinary spaces and };, with optional
   trailing whitespace in the comment blanked code, a complete trailing comment blanked to spaces
   included, so no indentation, one space, nonbreaking spaces, two or four tabs, and tabs mixed
   with a space there refuse. A proof run only, in addition: the rootObject line, one tab; the
   header and object closing of an ownership object, meaning an object that is a PBXProject, an
   XCConfigurationList, or a native, aggregate, or legacy target, or that carries a direct
   buildConfigurationList, buildConfigurations, or targets entry, two tabs; that object's isa
   line, three tabs; the buildConfigurationList line of the project and of each target, the
   PBXProject targets opening, and each XCConfigurationList buildConfigurations opening, three
   tabs. A configuration isa line, its buildSettings opening, and every other configuration body
   line but the buildSettings closing, and a targets or buildConfigurations item line holding one
   plain id alone and its list closing line, may carry any leading whitespace or none, spaces,
   tabs, and a nonbreaking space included. No other line has an indentation restriction in this
   parser, though its token, shape, scan, and graph rules still apply.
   The configuration ownership graph is
   closed and no wider: every XCConfigurationList is named by exactly one
   buildConfigurationList, the project's or one native, aggregate, or legacy target's (an
   arbitrary or dependency reference to a list id is outside that count), every such target
   carries its own list, every configuration is owned exactly once and carries exactly one
   explicit nonempty direct name line, never its header comment, the value unescaped in
   ordinary, unicode, and octal spelling alike and free of C0, delete, C1, and invisible
   format characters and of surrounding whitespace, quoted plain and unquoted spellings read
   as the same name and names unique within each list, the app Debug and Release read from
   those explicit lines stand in the same list under exactly one PBXNativeTarget, and the
   project plain targets list names exactly the target objects, that app target included,
   with no duplicate, unanswered, or non target id. A uniquely named extra configuration, a
   Beta included, and lists that do not mirror each other are not refused. In code, missing,
   duplicate, ambiguous, unparseable, quoted or escaped ids and ownership keys, or compact,
   conditional, nested, stray, shared, unowned, unreferenced, or mismatched root, target, list,
   or configuration ownership that breaks the graph or line rules above therefore fails closed
   whether it stands alone or beside a plain proof, between the configuration markers or
   elsewhere, a second no bundle, foreign, or TEST_HOST Debug or Release in the app list, a
   duplicate or escaped name in any list, and an unnamed or empty named configuration included.
   Commented text is no object and supplies no proof. Other references are not proved and not
   claimed: mainGroup, phases, file
   references, dependencies, arbitrary references to a list id, package references beyond
   their objects counting, productType, target names and product references, configuration
   mirroring across lists, defaultConfigurationName, archive and object versions, extra top
   level keys, and an unknown ordinary isa stand outside this graph. A real generated ownership shape this
   refuses is parser shape to state with the real line in hand, not a bad project. A project
   needing no no bundle conditional is not made to carry that proof. A project level plain
   signing switch set to NO is preexisting switch scope outside the app switch check, survives,
   and is not claimed cleared. The recognized line is
   removed before any plain signing key is written or cleared, counted in the result, and
   named in the signing report, so it can never compete with the plain manual identity. Manual,
   Apple Distribution, the team, and the profile then stand only on exactly one app Debug and
   one app Release and plain guarded signing keys are cleared from every other configuration.
   In a run where that proof was needed, no package, test, project, or foreign target shares
   those configurations either, because the closed graph proved their one native target. A
   run needing no no bundle conditional identifies the app by bundle id in the configurations
   alone and claims no target ownership. Every other conditional watched
   key still fails closed: other SDKs, the simulator, config conditions, several conditions,
   conditional style, team, profile, legacy profile, bundle id, or signing switches. A foreign
   bundle, a strangely named, unnamed, test shaped, stray, or unproved no bundle configuration, a duplicated recognized
   conditional, an escaped key, condition, or value, a variable value, a nested or outside
   dictionary placement, an unparseable watched line, and a comment or quote structure edit
   also fail closed.
   The profile name and the team id are written into the signing report, the run log, and the saved
   artifact. They are identifiers, not credential values, but they do enter artifacts.
   Base configuration files are unread, plainly: a baseConfigurationReference is counted and
   named in the signing report, no xcconfig is opened, and a signing key inside an xcconfig,
   exactly where generated Pods settings live, is outside this parser. Comments are read as
   comments, quote aware, and every scan, setting parse, identity read, count, edit, and
   readback reads the comment blanked code lines, so a comment naming the class or a guarded
   key, and a full setting shaped line inside a multiline comment, a bundle identifier, a
   conditional or duplicate key, or all four signing keys together, neither hide a block,
   identify one, sign one in the comment,
   nor false fails a correct one; a key missing from code is inserted immediately before the one
   parsed dictionary closing line, in code inside the dictionary. No edit removes comment
   structure: a line the edit would replace or drop that begins or ends inside a block comment or a
   quoted string, a setting ending with a comment opener included, is refused whole, so commented
   switches, identity, and prose can never be unlocked into code. A complete comment on an edited
   line stays editable. Code is scanned after old style plist escapes are decoded
   for the scan, so an escaped class or key spelling is seen and refused. A compact one line
   configuration and a non 24 hex id still refuse in the safe direction. A CRLF project, a
   buildSettings dictionary whose opening and direct lines carry any leading whitespace or
   none and whose closing stands in exactly three tabs or two or more ordinary spaces, and a
   complete trailing comment on that closing line read as ordinary; the other closing shapes
   named in the indentation rules above refuse. Named false fails beyond the generated shape, safe direction: an innocent nested
   dictionary inside buildSettings, a list item holding unquoted words and a space with no comma,
   and an unquoted URL whose slashes read as a comment, because Xcode writes quoted URLs, one
   item to a line, and no nested build setting dictionary.
   Hand made fixtures prove none of the real prebuild project, Pods project, package graph, or
   xcconfig shapes beyond the one December 14, 2026 real run fact above, that a Debug
   configuration carried a conditional `CODE_SIGN_IDENTITY` and this step failed closed with
   no IPA.
6. The finished IPA is checked three ways: its identity (bundle id, version, build, executable,
   and device family), its embedded JavaScript bundle, and its symbols. All three are bound to
   the one named app, `Payload/LabelLeaf.app`: the identity step requires exactly one lowercase .app
   Info.plist and that exact app (the any letter case app count is the bundle and symbol gates), requires CFBundleExecutable to name LabelLeaf, and runs the
   device family gate on the finished IPA itself, its record hashed with the rest. The bundle
   and symbol gates each require exactly one app anywhere in any letter case (.APP counts as an
   app, a nested .appex does not), with a nonempty
   Info.plist, a nonempty LabelLeaf executable, and the bundle or binaries inside that same app,
   so identity can never come from one app and a bundle or symbols from another, and directory
   listing order never picks one. `scripts/check_ipa_symbols.py` fails closed when a tool exits
   non-zero, and it is never vacuous: the executable must be Mach-O, at least one Mach-O binary is
   required, the SDK must hold text stubs and yield nonempty export lists, the loaded SDK set must
   hold every sentinel symbol, _objc_msgSend, _strlen, _swift_once, and _OBJC_CLASS_$_NSString, or
   the check fails as an SDK parser failure before any app symbol is resolved (repair19; a self
   test of the parser, never an allowlist, and no loaded count floor, because no real export count
   is in evidence to set one), every binary must yield
   nonempty nm output with at least one parsed defined symbol and one parsed undefined line, the
   whole app must yield at least one strong undefined symbol, and any unrecognized nonblank nm
   line fails the gate instead of reading as no symbols, with a report file written on that
   failure too. The symbol gate also parses the finished plist itself: CFBundleExecutable
   LabelLeaf, the app bundle identifier, and UIDeviceFamily exactly the integer list [1].
   Every strong reference resolves as the loader binds it, none skipped: a reference naming a
   shipped binary must be defined by that binary itself, so a symbol found in a different
   shipped binary than the one named fails, never clears for review; a named library that did
   not ship must be in the SDK export lists; flat namespace, dynamically looked up, and unnamed
   strong references resolve against the shipped binaries or those lists, and an unresolved
   one fails. The short name nm prints is not a binary identity, so if two shipped binaries
   claim one name, a framework beside a dylib of that name or two frameworks carrying one
   basename, the gate refuses with both paths named instead of merging them; a versioned
   libFoo.1.dylib answers to libFoo.1 and libFoo. Bracket attributes read where nm prints them,
   before the kind, the ordinary executable header line included. SDK evidence is the stub
   export and reexport lists only (symbols, weak and thread local symbols, Objective C and weak
   Objective C classes, ivars, and exception types, never a stub's own undefined list), never
   every word in a stub, so an architecture word resolves nothing. A block contributes only
   when its own version 4 targets list holds the exact entry arm64-ios, or arm64-ios carrying
   only a numeric version such as arm64-ios27.2 (repair19), or its own older archs list holds
   the exact entry arm64, both when it states both: an unplaced block, a bare list before any
   section, a list in a comment, file level placement a block does not restate, and armv7,
   simulator, Mac Catalyst, and macOS blocks contribute nothing, and an arm64e block
   contributes only under the repair28 document rule below, a versioned simulator or
   macabi spelling included, and no unplaced list defaults to arm64. File level placement is
   never inherited because tapi does not inherit it: its version 4 reader requires targets on
   every export, reexport, and undefined section, skips a section whose targets are empty, and
   adds a section's symbols for that section's own targets only (llvm/lib/TextAPI/TextStub.cpp,
   MappingTraits<SymbolSection> and NormalizedTBD_V4::denormalize). That same open source reader
   reads no versioned target spelling at all; the versioned rule stands by the repair19 brief as
   one candidate the census can confirm or rule out, strictly arm64 iOS device.
   Repair28, from real run 49641808266: the iPhoneOS 27.2 census read 752 stubs and 1,291
   documents, every document tbd-version 4 stating file level arm64e-ios and arm64e.x1-ios,
   only 62 stating arm64-ios too, Foundation, libobjc, libswiftCore, and UIKit yielding
   nothing and all four sentinels absent, fail closed, while that same run compiled and linked
   the plain arm64 executable against that SDK and archived and exported it. So only a
   tbd-version 4 document whose parsed file level targets hold arm64e-ios exactly may place a
   block by its own targets holding arm64e-ios exactly, targets its only placement key.
   Repair29 decides that eligibility once per document from all gate visible evidence, never
   from surviving parsed lists alone: the parsed file level entries, the parsed exports and
   reexports blocks, the parser info record of those blocks, ambiguity, placement keys
   present, and list forms included, and the census placement scan
   of that one document, which reads every section, undefineds and reexported libraries
   included. Fallback fires only when no accepted arm64 entry, targets arm64-ios exactly or
   with a numeric version only or archs arm64 exactly, appears at file level or in any section
   in any placement form the gate can see, flow, block sequence, wrapped, quoted, nested, or
   mixed, when no block is ambiguous in a way the parser records, and when no targets or archs
   key is stated in an unread form at file level or in any block, scalar, block scalar, nested,
   mixed, mapping, or empty included, whatever that unread value may name. A placement key
   this parser cannot read is not evidence that arm64 is absent, and the block being placed
   counts its placement keys from the parser info record, so an unread archs key beside a clean
   targets list means targets is not the only placement key. Repair30 makes that accounting
   whole, after both repair29 audits: every placement key the gate can see, every dash block
   in every section, and every section line is readable evidence, non placement content read
   whole, or blocking evidence, and no caller drops a block, section, or placement and lets
   silence speak for it. A flow placement list is readable only when its own bracket closed
   it outside any quote, every item is a token the grammar reads whole, an alias item unread
   exactly as an alias value is, and nothing but a separator or its container close stands
   after it, inside a flow mapping exactly as standing alone. An other section block the
   grammar cannot place whole stops the fallback for that document, a stray line beside an
   ambiguity included, while a clean flow mapping block and a plain or closed quoted scalar
   sequence item, allowable clients and flags included, read whole and stop nothing, and a
   duplicated known key inside a flow mapping is ambiguous. Dash content under a valued key,
   plain, quoted, alias, flow, anchor, or tag alike, blocks whatever it names, another key's
   block scalar or quoted scalar body staying scalar text, and an unclosed stretch blocks.
   Exports and reexports still refuse the stub plainly where the existing grammar refuses,
   and stopping the fallback keeps clean strict arm64 blocks whole. Adding malformed content
   can never make the gate more permissive. Repair31 extends that one invariant over the
   document, not only over the blocks the collectors recognize, after both repair30 audits:
   every line and every node of a fallback candidate is accounted exactly once as readable
   evidence, non placement content read whole, or blocking evidence. A section body is judged
   in the one form it takes whether or not a dash ever arrives, mixed forms, an alias or merge
   body, a duplicated known key, and a stray line blocking on their own lines; tab indentation
   blocks rather than standing invisible, exports keeping its plain refusal; every key token
   at every mapping level must be a key the grammar reads whole, an alias, merge, double quoted
   escape, spaced, tight, anchored, tagged, or explicit key unread whatever it names, with no
   decoder added and clean quoted flow keys with no escape readable; every flow value is judged
   at its root in the one scan, trailing junk and an alias item blocking there exactly as in a
   placement list; a valued key accounts for its continuations, plain prose staying prose only
   while its deeper lines are bare plain lines stating no structure in the shared
   classification, block and quoted scalar bodies staying scalar text; and an unknown key
   subtree is traversed however deep, ambiguity one judgment over every block and flow mapping
   on the existing known key set, a duplicated unknown key stopping nothing. Removing a later
   dash can never make blocked lines clean, and stopping the fallback keeps clean strict arm64
   blocks whole. Repair32 finishes that accounting as the one judgment, after both repair31
   audits. The older other section collector adds no blocking record, and no content before a
   dash, first dash column, or later dash state decides eligibility; other sections reach the
   decision only through the document accounting and the census placement evidence beside it,
   exports and reexports keeping the existing plain refusal grammar. A block sequence standing
   as the value of an accounted key is that key's value at every nesting, a key column sequence
   included, so flow and block sequence spellings of the same clean mapping or nested subtree
   load with the same exact count, while stray content, mapping lines beside dash blocks at the
   same level, and the arm64, duplicated, alias, merge, tab, unread, and unplaceable siblings
   block on their own lines in the accounting. A plain scalar is read whole only when no mapping
   indicator stands anywhere in it, by the one shared colon rule: a colon with separation after
   it, a colon at the text end after comment stripping, a colon before a separator or a
   container or quote opener or close, or a colon with separation before it, whatever it names and in a
   valued key, a section body, a sequence or flow item or value, and a continuation alike, never
   by a look for a placement spelling first. A tight colon followed immediately by an ordinary
   scalar character, a URL, a time or ratio spelling, and a tight colon word included, and
   brackets holding no such indicator stay scalar text. Plain prose is prose only while none of
   its lines, the valued key line included, states structure; comments and block and quoted
   scalar bodies are not plain scalars, and no structural meaning is read from them. Comments and prose stay non
   evidence: arm64 in a comment, in install name prose, inside another key's scalar, in a
   quoted list fake, or as a symbol name stops nothing and loads nothing. A document stating
   arm64 anywhere gate visible keeps the strict rule whole, clean readable arm64 blocks
   included, and evidence in one document neither poisons nor lends eligibility to the next,
   arm64e.x1-ios never places alone, versioned arm64e and archs arm64e contribute nothing,
   file level placement is still never inherited, no allowlist or symbol exception is added,
   and the census counts fallback blocks placed. That is evidence about how this SDK presents
   its iOS device interface, not a claim that arm64 and arm64e binaries are interchangeable. A JSON stub or one stating tbd-version 5 or later is refused plainly by name,
   because this parser does not read that shape. Only a directory component ending in .app is
   an app bundle, so a resource file of that name is no second app, and the built folder walk
   lists directories as entries, so an empty nested Other.app folder counts there exactly as
   the same empty directory entry counts in an IPA. Stub lists are read only from keys at a
   block's own indentation, comments stripped with an unquoted apostrophe opening no quote, and
   every other key is skipped with its whole value, so a quoted or plain scalar, tight spelling
   included, a flow or nested mapping, a block scalar, a nested sequence, a duplicated known key,
   and a comment after a word like don't each export and place nothing. Repair19 and repair20
   read a known key's block sequence indented under it or at the key's own column, the ordinary
   YAML spelling, by the flow list rules: each item one plain token or one closed quoted scalar,
   unquoted as a flow entry is; a nested, mapping, empty, spaced, comma, run on, or trailing
   item makes the whole list contribute nothing; an anchor, tag, or alias item, an unclosed
   quote, a misaligned or stray line, and a tab refuse the whole stub by name, and the census
   names the key column form as its own form. The report carries a stub census before any
   verdict, and before a stub refusal too: stubs and documents read, tbd versions and tags, top
   level keys, every distinct file level and block placement entry, blocks placed against
   unplaced with each reason, known and other block keys, list forms, symbols loaded, the
   lowest and highest per stub yields, and the Foundation, libobjc, libSystem, libswiftCore,
   and UIKit stubs by yield. Repair20: the placement listings carry no cap and no cut entry,
   and a census only scan reads placement lists in every section, undefineds and reexported
   libraries included, mixed and nested lists included, exporting nothing. Repair21, after
   both repair20 audits: that scan is one quote aware, iterative flow reading, never a text regex
   over a mapping, so a placement list in a flow mapping nested in a flow list, in either nested
   in the other, behind repeated dashes or a tab between a dash and its key, or in a wrapped list
   whose continuation begins at the start of its line with a key shaped entry is read whole, while
   a quoted scalar spelling a list, escapes included, counts nothing. Nesting past 4096 flow
   containers or dash items, the one stated census limit, refuses the stub by name, fail closed,
   with the partial census of the stubs read whole before it, never a recursion error and never
   a census quietly missing. Repair22, after both repair21 audits, makes that reading truly
   iterative where container kinds alternate: every census flow path, flow entries, flow
   placement, mixed entries, implicit and explicit mappings, placement lists, nonplacement
   values, and a list nested under a value that is not itself a list, goes through one bounded
   state machine whose open containers stand on one explicit stack, and no census function
   calls itself, directly or through another, once per nesting level, the block mapping lines
   under a sequence item included. The limit counting basis, unchanged: 4096 nested flow
   containers open at once in one flow value, lists and mappings counted together, or repeated
   dash items nested on a block line or in a block sequence, with the dash items that directly
   hold a sequence or bare flow value counted in its base. At exactly 4096 an alternating value
   reads whole; past it, unclosed openers included, the stub refuses by name with the partial
   census and no recursion error. The scan reads each character once and never re-reads inner
   text for a level; a mixed entry keeps its own text sliced once and printed whole, so a
   deeply alternating synthetic value can still make the placement line long in proportion to
   the mixed spellings it states. A flow key is a whole token read quote aware and accepted
   only when it is exactly targets or exactly archs in a key position, so a dash or tight colon
   inside a plain key invents no placement, while an explicit flow key reads with spaces, tabs,
   or line breaks between its mark, token, colon, and list. A block scalar is recognized after
   any anchor or tag, both in either order included, and its body counts nothing. Repair23,
   after both repair22 audits, decides the context first and separates the two flow indicators.
   A block key is read in block context, a quoted key quote aware, escapes and doubled quotes
   included, and a plain key to its real mapping indicator, so a comma, bracket, brace, colon,
   or hash in that key is key text and never hides the block scalar header after it, while a
   value or item that is itself a flow container stays flow and is never reinterpreted as a
   block key to go looking for a scalar. In flow context a dash still counts only with the
   separation YAML requires, while a complex key mark in an explicit key position needs no
   following separation and may stand tight against the whole key token or quoted key after it;
   the whole token boundary rule still governs what follows the mark, so a joined key invents
   nothing, and a question mark inside a quoted or plain token, joined to the token before it,
   in a comment, or in scalar text is no mark. This is a flow rule only. Repair24, after both
   repair23 audits, puts that decision in one structural flow context used by every reader of
   the same flow text, comment stripping, flow openness, balanced bracket reading, flow list
   entry splitting, and the census state machine with its plain token reader included. A quoted
   key tight against a complex key mark is therefore quoted for every reader, so a separated
   hash, bracket, brace, comma, or colon inside it is key text and can neither cut the line as
   a comment nor make a closed value swallow the real list after it. The context stands across
   wrapped flow lines, a block scalar body stays scalar text and changes no context, and a
   question mark in a plain token, joined to the token before it, doubled, standing as a second
   mark, in quotes, in a comment, or in scalar text opens no quote. Repair25, after both
   repair24 audits, makes the context lifetime around that one context structural too. Comment
   stripping decides each block line first, indentation, dash items, explicit indicators, node
   properties, and a quoted or plain key to its real mapping indicator, and only a node that is
   itself a flow container or a quoted scalar reaches the flow machine. A plain block scalar key
   holding an opening or closing bracket or brace, a comma, a tight colon, a tight hash, or a
   question mark therefore opens no depth, its body is excepted whole under the same indentation
   rule the later readers use, and an unclosed quote, bracket, hash, or fake list in that body
   leaks nothing into the real lines after it. An open quoted scalar keeps its quote, backslash
   escape, and doubled quote state across every wrapped line in block and flow position alike,
   so a separated hash inside it is text and the real comment after the closing quote still
   cuts, while an apostrophe in a plain token, a quote inside a plain scalar, and a quote in a
   comment open nothing. A stretch that closes keeps every line it took, a key shaped
   continuation included; a malformed stretch still open at the end of the stub is bounded at
   the first block structure at or shallower than the line that opened it, so the following
   section is read again in block context and no quote or depth leaks into it or across stubs.
   Repair26, after both repair25 audits, puts every reader on one shared block and flow
   classification and one recovery decision: comment stripping, the gate block reader, the
   census lines, census sequences and items, and scalar bodies. A plain key runs to its real
   mapping indicator, a tight colon directly before a bracket, brace, or quote in the key
   included, and only a line stating no real indicator at all reads the tight flow spelling
   this checker has always read. Plain block text in exports, nested and multiline included,
   opens no flow depth and no quote. A block scalar header on the line after its key or dash,
   with chomping and indentation indicators and properties in every order, answers to the
   node that owns it, so its body at the header column is scalar text. The census reaches a
   flow node under any valid simple block key, dotted, comma, quoted, digit first, spaced,
   bracketed, slash, and hash keys included. A malformed stretch gives back the first
   structure at or shallower than its opening line in every reader, a same column mapping or
   dash item included, and a close that stands only in a later scalar body keeps nothing.
   Repair27, after the repair26 audits, decides quote openness from quote state itself in
   that one shared flow context, never from the previous character. A pending single quote
   is the only quote state that may already have closed its scalar, because only an adjacent
   second single quote turns it into doubled text; an opening quote standing last, doubled
   single quote text, escaped double quote text, a trailing backslash, and ordinary
   unterminated text are open, so a wrapped quoted scalar ending a line in any of them keeps
   its continuation in block and flow position alike. A scalar that truly closes at a line
   end still reads closed, an escaped backslash before its closing quote included, the real
   comment after a closing quote still cuts, and a malformed unclosed stretch keeps the one
   shared recovery bound.
   The census is
   still not a general YAML parser: a block complex key, an alias standing for a list, and a
   list hidden in a scalar are not guessed at. A partial census covers exactly the stubs read whole before the stop, the refused stub's own
   partial counts rolled back; and an SDK with no stubs, or stubs yielding no symbols, fails
   as the sentinel SDK parser failure naming the census and every missing sentinel. The census
   holds counts, key names, placement entries, and stub paths only, never a stub body, and
   every listing apart from placement is bounded. The standard document
   shape reads too: a document header, alone or with its tapi tag, opens a document, a document
   end line of three dots alone closes the current block and section and is never appended to a
   block, so a stub whose exports or reexports stand last keeps its last block, and an umbrella
   stub holding several documents is read document by document. Content after a document end or
   directive with no following header, a header holding more than a tag, a flow or JSON document,
   a version 5 document behind a version 4 one, and a top level key stated twice in one document,
   an exports section included, each refuse plainly by name. A top level key is read in the one
   bare tight spelling tapi writes, underscores included, and no other nonblank line at the start
   of its line is appended to an open section: a quoted, single quoted, spaced colon, tight
   value, complex, anchored, tagged, or otherwise unrecognized top level line refuses plainly by
   name, a section dash line there aside, so a quoted or spaced undefineds or second exports key
   can never inherit exports and a stub's own undefineds are never read in any spelling. Content
   before an export section's first block, a line at or shallower than its dash column that is no
   dash there, a shallower dash, and any block line the grammar cannot place, an indented section
   spelling, stray junk, quoted key, flow mapping block, anchor, tag, alias, or unclosed value
   included, refuse the whole stub. A tbd-version line in any spelling but a bare key with a
   plain integer refuses rather than reading as no version, and 5 or later refuses in every
   document. A flow continuation at the start of its line or at the dash column is not the tapi
   shape and refuses in the safe direction. That is the tapi shape, not
   a general YAML parser, stated plainly. The nm non-external (was a private external) defined line
   parses and is never counted as a defined external, and an undefined non-external line refuses
   plainly instead of resolving as a strong reference. The
   approximation, plainly: stub list presence in the SDK as a whole, not proof the named system
   library exports it and not reexport graph proof. A real reexported shipped symbol, a private
   system symbol in no stub, an intentional dynamic lookup meant to be tolerated missing, a
   dummy framework with no undefined lines, a binary with no defined externals, and real nm or
   file shapes beyond the parser would each stop a correct build in the safe direction.
   A real run that reaches this gate may need a stated rule change there, never a silent loosening. Weak undefined
   references are parsed evidence only and are not resolved.
   `scripts/ipa-bundle-gate.ts` requires exactly one bundle whose name ends in `.jsbundle` in any letter
   case anywhere in the archive, spelled `main.jsbundle` at the app root, at or above the size
   floor. The exact rule is at or above 100,000 bytes: exactly 100,000 clears the size rule. A
   loose bundle beside the app inside Payload counts, a real loose bundle outside Payload counts and
   is covered by its own test, and a second bundle deep in the app counts; an ignored SwiftSupport
   dylib does not. A directory ending in .jsbundle counts as a bundle directory at zero bytes,
   empty or holding files, in an IPA and a built folder alike. The unzip listing text an IPA read depends on is parsed strictly and cross checked,
   so a malformed, truncated, or ambiguous listing fails closed.
   The bundle rule at or above the floor is size only, labeled that way in code and in every report
   it writes. Bundle content is not checked: 100,000 bytes of anything named `main.jsbundle` would clear
   the size rule. No Hermes magic and no plain JavaScript shape are asserted, because neither can be
   stated safely without a real bundle from this app to read one from. The store hook literal scan is
   a literal scan only and is never read as proof about Hermes bytecode. Real bundle content is a
   named residual.
7. The export step asserts that exactly one IPA came out before it copies it to one fixed path.
8. The hash chain, stated exactly. The hash step first asserts `LabelLeaf.ipa` is present and
   nonempty and every report nonempty, with one named exception: `report/typecheck.txt`, because a
   passing tsc prints nothing and `tests-gate.txt` records its exit code. It then runs one
   `shasum` command naming the IPA and every report, written to the hash file first, never a brace
   compound piped to `tee`. One command fails if any named file is missing. A separate assert
   immediately before the artifact save requires the IPA and the hash file present and nonempty
   again and re-runs the hash check itself, so the saved IPA and reports are proved byte identical
   to the hashed files, not merely present after a swap. That single `shasum`, the nonempty
   asserts, and that re-check are the chain. Generated candidates are counted, never first picked:
   one Info.plist, one project, one workspace in each workflow, one built app, and one exported
   IPA. An Expo package.json with no plain version string fails the alignment step, report only
   packages included, and the source check fails closed when a named file is missing or a grep
   read errors, so a rename can never turn a gate vacuous.
   `if-no-files-found: error` only fires when no file matches at all, so it is not the chain, and the
   hash step naming the IPA was never by itself proof that a build reaching the artifact held it.
9. The tee audit, stated exactly. No claim is made that every other `tee` is a single command under
   pipefail, because that sentence was false as a blanket. What the code now holds is narrower and
   checked shape by shape: neither workflow pipes a brace compound into a pipeline; summary compounds
   are standalone redirections under errexit; each remaining `tee` carries one command or one `echo`
   or `printf` under pipefail, or reads a file already written; version, identity, and path reads are
   their own assignments, never substitutions inside `test`, `printf`, `echo`, or an argument list;
   search and count pipelines that may find nothing keep a stated `|| true` only so a plain message
   or count check below them, which fails closed, stays reachable; the intentional report only
   install check records its exit code; cleanup and old simulator deletion stay best effort and prove
   nothing. Each shape, listed here so no report has to be trusted for it: in the build workflow,
   `tee -a` reading the alignment file already written; source verify, the signing scope
   script, archive xcodebuild, and export xcodebuild, each one command piped to tee under
   pipefail; one identity echo whose values were read in their own assignments first. In the
   screenshot workflow, simulator xcodebuild as one command to tee, and one identity echo the
   same way. In the test gate, tsc and vitest each as its own pipeline with its status recorded,
   and one printf of the two recorded statuses. Summary brace compounds in both workflows and
   the test gate are standalone redirections, never pipeline heads, and the hash step is one
   shasum written to its file first. No other tee exists in the iOS workflows or scripts. Executed tests cover a missing IPA with
   reports present, an empty IPA, a missing report, correct hashes when all is present, the artifact
   assert, a failing first command in a single command tee pipeline, and a missing report inside a
   standalone summary compound.

## The simulator screenshot workflow

`.github/workflows/ios-simulator-screenshots.yml` is manual only. It is written to build Release from
this source for an iPhone simulator and capture five screens. No real capture exists yet, and no line
here claims one does.

1. The build number is a required input with no default, so a later run cannot accept a stale number.
   The workflow cross checks it directly against `ios.buildNumber` in app.json, never only
   indirectly through prebuild, and the built plist must equal both.
2. The typecheck and the test suite run through the same `scripts/run-test-gate.sh` before prebuild.
3. The swipe and accessibility tools are installed before the long build: the workflow taps `meta/fb`,
   installs `meta/fb/idb`, and checks `idb --version` and `idb_companion --version`, each version and
   path check its own assignment, empty output failing too, and the capture script makes both version
   commands fatal again. Plainly: idb is unpinned and the whole tap is trusted. The exact installed
   versions and paths are recorded in the artifact. The brew tap, trust, and `meta/fb/idb` lines
   matching current guidance prove the formula name, not the runner, not the companion behavior under
   Xcode 27, and not any dump shape or swipe. No pin is claimed because no runner proved one is
   available. `simctl` can send no swipe and read no accessibility tree.
4. One fresh simulator is created and booted per run. Selection is deterministic and the words say
   exactly what the code does, in three tiers: the last iPhone Pro Max device type in version sort;
   otherwise the last plain iPhone device type in version sort, where plain means the listed name is
   exactly the number before its identifier, so no Pro, no e model, and no SE can be picked by that
   tier; otherwise the last remaining iPhone device type in version sort, whatever model that is, said
   plainly and never called plain or newest. Lines the runner marks unavailable are excluded from every
   runtime and device type lookup. The exact device type, runtime, selection rule, and UDID
   are recorded in the artifact. Which models a real runner lists, and whether one boots, is unproved.
   Boot, bootstatus, and a launchctl listing do not prove the app is frontmost or settled.
5. The built app is confirmed iPhone only by `scripts/ios-device-family.ts`, which reads the
   `UIDeviceFamily` array from the built plist and requires exactly `[1]`, plain integer elements
   only in the text the parser reads. A universal app fails, a missing key fails closed, and a
   quoted string, float, or word element fails closed instead of being stripped into a number.
   The limit, plainly: whether real PlistBuddy quotes a string element at all is unproved, so a
   print of 1 is accepted on text alone, and real PlistBuddy type printing and the real built
   plist stay runner residuals. The bundle id, version, build, and CFBundleExecutable naming
   LabelLeaf are checked too.
6. The one embedded JavaScript bundle is asserted before install, by the same size only gate the
   release build uses.
7. Five captures, in order, and the workflow required list, the gate default, this doc, and the
   delivery report all name the same five: `01-first-launch`, `02-settings`, `02b-settings-plan`,
   `03-paywall-top`, and `04-paywall-scrolled`. The count change is flagged plainly: the scrolled
   Settings plan card is its own capture, `02b-settings-plan`, because that card is fourth and below
   the fold. Settings at the top is never asked for plan words, and no unscrolled rule requires below
   the fold text.
8. No fixed sleep decides a screen is ready. Each screen is polled with a bound through the gate's own
   parser, and it counts as settled only when the named rule passes on framed words inside the screen
   and two dumps a poll apart carry the same visible identity. A screen that never settles fails
   closed at the bound with a plain message. A scrolled screen is reached by bounded swipes sized from
   the dump's own screen in points, so a smaller fallback iPhone is swiped inside its own screen.
   Polling the accessibility tree and swiping are machinery only: no app test hook, route, or visible
   change. What still is not proved by polling is named below: frontmost in the system sense,
   navigation stack and modal accessibility behavior, the real dump shape, and real swipe behavior.
9. Each capture is dump, PNG, dump: the accessibility tree right before and right after the picture,
   and the gate requires the same visible identity in both, screen frame included, with both dump
   shapes agreeing with the PNG. That catches a change that stays for the second dump. It cannot
   catch a picture only overlay present for the PNG and gone by the second dump, and nothing here
   claims it can: with no OCR, a person looking at the real captures stays a named residual.
10. The gate, `scripts/screenshot-gate.ts`, does not know the screen in any stronger sense than this:
    the dumps are parsed as JSON, never searched as loose text; a dump with no parseable screen frame
    fails closed; every required group must sit on its own distinct element, frame, and words,
    no two picked frames overlapping by more than a quarter of the smaller, never one
    conglomerate label or copies of it, and an element matching another required group
    satisfies neither. Its plausibly sized parsed frame lies fully inside that screen, so words
    below the fold, offscreen, hidden on the element or any ancestor, by a boolean, string, or
    numeric hidden flag, or by a stated opacity or alpha below 0.44, this app's own disabled
    style of 0.45 less a rounding hair, so a control the app renders disabled is on the screen
    and anything dimmer satisfies nothing, one point tall, full screen,
    or with no frame satisfy nothing; words that prove another screen count only when their
    frame is actually visible, so a hidden or offscreen screen underneath cannot trip them,
    while a non hidden system prompt, alert, or app error fails closed whatever its frame,
    frameless, zero size, or offscreen included; the pixels inside
    every required element frame must carry real ink against that frame's own ground, the frame as a
    whole must not be blank, and it must hold the flat areas a real screen holds, so a mostly blank
    frame with a logo and a status bar fails on the empty required frames and color noise or a color
    gradient fails on flatness.
    There is no OCR. The accessibility sidecar is still trusted for which words the ink spells, once
    the words carry frames inside the screen and the pixels in those frames carry ink on flat ground.
    A hand made picture with flat ground and ink in exactly the right frames, beside a correct
    sidecar, is unproved by this gate. That is a named residual, not a claim.
11. The paywall top must show the store failure words or real plan words from a real store answer,
    an explicit either or, never neither and never a typed price. A spinner only tree, a missing plan
    note on its own, and a title with Restore all fail, and failure words below the fold or offscreen
    do not satisfy the top capture. What the simulator store actually does, and whether the paywall
    reaches its store failure card or a real store answer in time, is unproved until a real capture
    exists and a person has looked at it. Nothing here says the store failure card is shown or was
    captured as it is. A real plan needs distinct elements and a currency shaped amount directly
    before the period words, a symbol or code standing against the amount where the app renders
    the store display price, never any digit anywhere before the period. That is a shape check
    only, not store proof, with no price, currency, or amount typed or expected. A three letter
    code must be a currency code the runtime knows, so ABC and THE are no price, and the letter
    markers real storefronts print, Rp, RM, Rs, S/., Mex$, E£, SR, kr and kr., the ruble marker
    with its dot, the Arabic markers, and the Czech and other markers, read on either side of a
    grouped, Indian lakh grouped, or plain digit amount, never zero. A real code that is
    also a plain English word (ALL, TRY, TOP, PEN and their kin) and a bare R count only against
    a grouped or decimal amount, so a bare integer against one is prose, not a price, while a
    decimal amount against a word code can still be prose: shape only, stated. The other side of
    the balance, named exactly: a bare integer against a code or local marker that is not a plain
    English word reads as a price, 9 RON, CAD 9, 9 din, SR 9, 9 Br, 9 Ft, 9 kn, and 9 lek included,
    because several of those storefronts print bare integers in fact; a code tight against the
    amount reads too; and a three digit group after a separator reads as grouping, so a three
    decimal spelling cannot be told from a grouped amount by shape. The named dollar prefixes
    read, COL$, RD$, TT$, and Bds$ included. Decimal digits in any numbering system the runtime
   knows, fullwidth and the Arabic separators included, read as the digits they are, fullwidth
   and small currency glyphs and a nonbreaking space in the period included. A minus sign or any
   Unicode dash before the amount, a fullwidth, small, or nonbreaking minus and an em dash
   included, tight or separated by space, is no store plan, a dash separator before a real amount
   false failing with it in the safe direction, and the Choose control and
    the period are paired, monthly with a month and yearly with a year, never crossed. A digit
    block the runtime does not know,
    an unlisted local abbreviation, a word code against a bare integer, or a compact form would
    false fail in the safe direction, and the store failure
    path needs no price. A non hidden alert fails whatever its frame, the ordered strictness:
    this app does call the system alert in its queue and recovery paths, and none of the five
    captured states should trigger one, so a real dump carrying one stops loudly. A sidecar
    inventing the shape is the no OCR residual. The scrolled paywall is
    identified by two distinct legal terms lines only the paywall renders, with the Settings plan
    card words forbidden, because Restore purchases alone is Settings copy too and can never
    identify it.
12. The gate also fails a solid blank capture, a landscape capture, an iPhone undersized capture, a
    capture repeated byte for byte, a near identical capture, a scrolled capture that moved too
    little, and any required capture that is missing. The landscape fixture meets every other floor
    and fails only for landscape. The near identical fixture is built from real hand made PNG pixels
    through the difference code, not a fabricated difference number, and test names stay honest that
    the PNGs are hand made. PNG chunks are checked against their CRCs, and a corrupt, truncated, or
    unsupported PNG fails closed. A minimum gap that is not a plain share fails closed. Mixed sizes or
    mixed pixel formats are clean gate failures with a manifest and a plain reason, not a crash.
13. The images, both dumps per capture, the recorded idb versions and simulator record, and a JSON
    manifest with sizes, hashes, move percentages, and accessibility sizes are saved as artifacts,
    including when the gate fails.
14. No sample data door, test hook in app source, fake product, typed price, fake entitlement, or store
    claim is added. The Settings upgrade control exists and stays untouched.

## Proved by reading this source

1. Bundle id, version 1.1.0, iOS build number 3, `supportsTablet` false and
   `ITSAppUsesNonExemptEncryption` false in `app.json`.
2. No `ios/` folder in the tree. Expo generates it from `app.json` and the config plugins, so no hand
   edited native project can drift.
3. The signing scope, bundle gate, device family, and screenshot gate rules are ordinary source, and
   their rules are covered by tests in this repository. Those tests call the same functions the
   workflows call, and the test gate, the simulator boot fallback, the capture script stubs, and the
   named workflow steps are tested by running their own shell. Test counts and exit codes live in the
   delivery report for the round that ran them, with executed versus read only stated there. Builder
   counts are builder evidence only, never desk proof, and the builder does not grade its own fix.
4. No typed store price in source. The two product ids are the only store identifiers, and every price
   on the paywall comes from the store answer.
5. The purchase error listener reports a refused purchase to the screen and stays silent on a cancel. A
   failed purchase grants nothing.
6. The Android print adapter answers the print system exactly once, honors page ranges, and fails
   closed. iOS printing goes through the local print module with the exact size PDF: a counted
   free run hides the system dialog copies and page range controls, a paid run and calibration keep
   them, and a cancel, an error, or a missing native module counts nothing. There is no fallback
   dialog. Whether the controls are hidden on a real iPhone stays phone proof, below.

## Not proved by this report, and not claimed

Every residual below stays unproved. Even a clear machinery audit proves none of them.

1. The exact runner and Xcode 27 beyond the two run facts above, the December 15, 2026 archive,
   export, identity, and bundle passes included: what the runner lists, its Xcode selection in
   detail, and whether the repaired symbol gate clears a real artifact there.
2. The real prebuild project shape beyond that one run fact, a Debug configuration carrying a
   conditional `CODE_SIGN_IDENTITY`, including the rest of its quoted keys, comments, isa
   lines, rootObject, project, target, and configuration list ownership objects, and base configuration files (xcconfigs are unread), the Pods and package graph, and
   pod install. Hand made project fixtures prove none of the rest of those shapes, and whether
   the repair15 rule reads the next real generated project whole is unproved until a run does.
3. The symbols of a real artifact, no IPA having survived the December 15, 2026 run to audit,
   including real nm and file shapes,
   reexports, private system symbols, dummy frameworks, dynamic lookups, duplicate binary
   names, the SDK stub version and shapes on that runner (the repair19 census on the next run
   is the evidence for them), and real bundle
   content. The bundle
   floor is size only and content is not checked. No signing material exists in this work and none was
   used.
4. Simulator boot, launch, and routes on a real runner, frontmost in the system sense, and navigation
   stack and modal accessibility behavior until a real dump.
5. Real idb install, its versions on a real runner, dump shape including the accessibility root
   shape, visibility, swipe coordinates and
   behavior, and Xcode 27 companion behavior. idb is unpinned and its whole tap is trusted.
6. Store failure timing, what the simulator store does, its locale and any real price shape, the
   simctl PNG format, and real captures
   looked at by a person. There is no OCR, so the sidecar is trusted for which words the ink spells,
   and a hand made picture with ink in exactly the right frames beside a correct sidecar is unproved.
7. A real iPhone, a printer, measured sheets, purchase, restore, cancel, and offline paid access.
8. The physical device hardware demonstration video the November 23, 2026 record asked for. That is
   Phil and hardware work, and nothing here claims it exists.
9. App Store Connect taking the build number, the listing, the privacy answers, the age rating, and
   review. Those are desk work in the console.
10. Any macOS, IPA, simulator, store, purchase, printer, hardware video, or review proof at all.

## What to run next, by who

| Step | Who | Where |
|---|---|---|
| Read the highest iOS build number | desk | App Store Connect |
| Start the build workflow with that number, upload off | desk or CI | GitHub Actions |
| Start the screenshot workflow with build number 3 | desk or CI | GitHub Actions |
| `scripts/ios-source-verify.sh <number>` by hand | desk | this source |
| iPhone launch, purchase, restore, print | desk | a real phone |
| Hardware demonstration video | Phil | real hardware |
| Listing and privacy answers | desk | App Store Connect |

Nothing in this file changes scope, price, products, versions, or claims. It is a readiness record only.
