# LabelLeaf iOS source readiness

Preparation only. This report covers the exact Apple release source at commit
`57d21db9f17f4c39ff441f2bac105a56e9815a0e`, version 1.1.0, Android versionCode 4, iOS build number 2,
bundle and package `com.gatheringmoss.labelleaf`, plus the machinery, test, and readiness record
changes made on top of it. It records what the source shows, what it cannot prove, and the one gate
that stays **fail closed** until the desk reads App Store Connect. No build, signature, archive,
workflow dispatch, upload, or submission was made in the repair17 work that updated this report,
and nothing here is submission ready.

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

Desk facts of December 14, 2026, taken as written and not rechecked here: Android build 4 is live on
Google Play. App Store Connect holds version 1.1.0 as REJECTED with only iOS build 1, so source build 2
is higher. The Apple record of November 23, 2026 asked where the purchases live and asked for a physical
device hardware demonstration video. The video is Phil's work on real hardware. Nothing here claims that
video exists, and no step in this source can produce it.

## The gate that is fail closed

`app.json` holds `ios.buildNumber` `"2"`. Source alone cannot know which iOS build numbers App Store
Connect holds, so no number is written into this repository as permanent truth:

1. The build number is not bumped in this source change.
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
   required, the SDK must hold text stubs and yield nonempty export lists, every binary must yield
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
   when its own version 4 targets list holds the exact entry arm64-ios or its own older archs
   list holds the exact entry arm64, both when it states both: an unplaced block, a bare list
   before any section, a list in a comment, file level placement a block does not restate, and
   armv7, arm64e, simulator, and macOS blocks contribute nothing, and no unplaced list defaults
   to arm64. A JSON stub or one stating tbd-version 5 or later is refused plainly by name,
   because this parser does not read that shape. Only a directory component ending in .app is
   an app bundle, so a resource file of that name is no second app, and the built folder walk
   lists directories as entries, so an empty nested Other.app folder counts there exactly as
   the same empty directory entry counts in an IPA. Stub lists are read only from keys at a
   block's own indentation, comments stripped with an unquoted apostrophe opening no quote, and
   every other key is skipped with its whole value, so a quoted or plain scalar, tight spelling
   included, a flow or nested mapping, a block scalar, a nested sequence, a duplicated known key,
   and a comment after a word like don't each export and place nothing. The standard document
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

1. Bundle id, version 1.1.0, iOS build number 2, `supportsTablet` false and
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
   closed. iOS printing is unchanged: `expo-print` with the exact size PDF through the system dialog.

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
   names, the SDK stub version and shapes on that runner, and real bundle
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
| Start the screenshot workflow with build number 2 | desk or CI | GitHub Actions |
| `scripts/ios-source-verify.sh <number>` by hand | desk | this source |
| iPhone launch, purchase, restore, print | desk | a real phone |
| Hardware demonstration video | Phil | real hardware |
| Listing and privacy answers | desk | App Store Connect |

Nothing in this file changes scope, price, products, versions, or claims. It is a readiness record only.
