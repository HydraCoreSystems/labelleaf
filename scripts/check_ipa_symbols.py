#!/usr/bin/env python3
"""Cross framework undefined symbol check for a finished IPA.

A launch crash in a sibling app (Guideline 2.1) was the system loader refusing to start the app because
ExpoModulesCore.framework referenced _OBJC_CLASS_$_RCTStatusBarAppearance and the shipped React.framework
did not define it. This script reproduces what the loader checks, on the built artifact, not the source tree:
every strong undefined symbol in every Mach-O binary inside the app must resolve the way the loader
binds it. A reference naming a shipped binary must be defined by that binary itself: defined in a
different shipped binary, or only in the SDK, fails, because two level namespace binding is the exact
launch crash family this gate exists for. A reference naming no shipped binary must be in the SDK
export lists. A flat namespace or dynamically looked up strong reference is resolved like any other,
against every shipped defined symbol plus the SDK, and an unresolved one fails; neither is skipped,
counted as examined and folded into CLEAR. A reference naming no library at all resolves the same way.
Anything left over fails the check, and a report file is written on failure too, unrecognized tool
output included.

The stated limits. SDK evidence is the export lists of the text stubs (symbols, weak symbols, thread
local symbols, Objective C classes, ivars and exception types), read as lists, never every word in a
stub, so an architecture word or a bare class name in prose resolves nothing. A block contributes only when it states
its own placement and that placement includes this app: in a version 4 targets list the exact
entry arm64-ios, or, repair19, arm64-ios carrying only a numeric version such as arm64-ios27.2,
or an exact arm64 entry in an older archs list. A block stating neither, a bare list before any
section, a list in a comment, and a block for armv7, a simulator, Mac Catalyst, or macOS
contribute nothing, and an arm64e block contributes only under the repair28 document rule as repair32 accounts it whole in one judgment below; no unplaced list defaults to arm64, and file level targets are never inherited
by a block that states none. That is tapi's own rule, not a guess: its version 4 reader requires
targets on every export, reexport, and undefined section, skips a section whose targets are empty,
and adds a section's symbols for that section's own targets only (llvm/lib/TextAPI/TextStub.cpp,
MappingTraits<SymbolSection> and NormalizedTBD_V4::denormalize). A known key's list reads as a
flow list or, repair19 and repair20, as a block sequence indented under its key or at the
key's own column, the ordinary YAML spelling, each under the same placement, duplication,
comment, quote, and refusal rules. A JSON stub or a stub stating tbd-version 5 or later is refused
plainly by name instead of yielding no tokens, because this parser does not read that shape and
the SDK version on a real runner stays a residual. Reexport sections are read under the same
placement rule for any symbol lists they carry; their library lists add nothing here, because SDK
evidence is already the SDK as a whole and a reexported stub is read in its own right. It is still stub list presence in the SDK as a whole, not proof
the named system library exports the symbol, not reexport graph proof, and not a real artifact: a real
reexported shipped symbol, a private system symbol in no stub, an intentional dynamic lookup the app
means to tolerate missing, a dummy framework with no undefined lines, and real nm or file shapes beyond
the parser would each stop this gate in the safe direction and need a stated rule change on a real run,
never a silent loosening. Weak undefined references are parsed evidence only and are not resolved here,
which is what weak means to the loader.

Repair19, the census and the sentinels. Run 49543634318 read 752 real iPhoneOS 27.2 stubs, loaded
9,921 exported symbols, and failed UNRESOLVED (5485), every entry a system library symbol,
_objc_msgSend, _strlen, _swift_once, and _OBJC_CLASS_$_NSString among them, and it printed nothing
about what it had read, so which stub shape it missed is not in evidence. The report now carries a
stub census before any verdict: stubs and documents read, tbd versions and document tags, top
level keys, every distinct placement entry in file level and block targets and archs lists, export
and reexport blocks placed against unplaced with the reason each unplaced block contributed
nothing, known and other block keys, list forms, symbols loaded, the lowest and highest per stub
yields, and the named sentinel stubs. Repair20, after both repair19 audits: the placement
listings carry no cap and no cut entry, and a census only scan reads placement lists in every
section, undefineds and reexported libraries included, mixed and nested lists included, without
exporting anything; the other listings stay bounded. Repair21, after both repair20 audits: that
scan is one quote aware, iterative flow reading, so a placement list in a flow mapping nested in
a flow list, in either nested in the other, behind repeated dashes or a tab, or in a wrapped
list whose continuation begins with a key shaped entry is read, a quoted scalar spelling a list
counts nothing, and nesting past one stated limit refuses the stub by name with the partial
census, never a recursion error. Repair22 makes that true for alternating lists and mappings too, with real whole token key boundaries, explicit flow keys, and anchored or tagged block scalars counted as scalars. Repair23 reads a block key in block context, so a comma, bracket, brace, colon, or hash in that key cannot hide its block scalar, and gives the flow complex key mark its own rule, so a tight explicit flow key reads while a dash still needs its separation. Repair24 puts quote recognition for every flow text reader in one structural context, so a quoted key tight against that mark is quoted for comment stripping, flow openness, flow list reading, and the census alike. Repair25 decides block and flow context before any text reaches that context, so a plain block scalar key holding a bracket or brace excepts its body whole, an open quoted scalar keeps its quote across wrapped lines in block and flow position alike, and a malformed stretch that never closes gives its following structure back with no quote or depth leaked into it. It holds counts, key names,
placement entries, and stub paths only, never a stub body. A stub refusal prints the census of
the stubs read whole before it, the refused stub's own partial counts rolled back, before the
refusal. An SDK with no stubs, or stubs yielding no symbols, fails as that same sentinel SDK
parser failure, naming the census and every missing sentinel. After the SDK loads, every sentinel symbol must be in the loaded set,
or the check fails as an SDK parser failure naming the census, never as thousands of unresolved
app symbols and never as a pass. No loaded count floor is used: no real iPhoneOS 27.2 export count
is in evidence to set one, and the sentinels are the self test.

Repair28, the iPhoneOS 27.2 document rule, from run 49641808266. That real SDK census read
752 stubs and 1,291 documents, every document tbd-version 4 stating file level arm64e-ios and
arm64e.x1-ios, only 62 stating arm64-ios too; Foundation, libobjc, libswiftCore, and UIKit
yielded nothing under the arm64 only rule and all four sentinels were absent, fail closed. In
that same run Xcode compiled and linked the plain arm64 LabelLeaf executable (Mach-O CPU type
arm64, subtype 0, LC_BUILD_VERSION platform iOS, SDK 27.2, read from headers, diagnosis only)
against that SDK, its arm64 SwiftCompile reading arm64e-apple-ios.swiftinterface files, and the
archive and export finished with no undefined symbol or tapi refusal. So in a document that
states no arm64 at all, this SDK presents arm64e-ios as the iOS device interface an arm64 app
links against; that is evidence about this SDK presentation, not a claim that arm64 and arm64e
binaries or objects are ABI interchangeable, which they are not. The rule is therefore document
scoped and exact: only a tbd-version 4 document whose parsed file level targets hold arm64e-ios
exactly may place a block by its own targets list holding arm64e-ios exactly, targets its only
placement key. Repair29 decides that eligibility once per document from all gate visible
evidence, never from surviving parsed lists alone: the parsed file level entries, the parsed
exports and reexports blocks, the parser info record of the exports and reexports blocks,
ambiguity, placement keys present, and list forms included, and the census placement scan of
that one document, which reads every section, undefineds and reexported libraries included.
Fallback fires only when no accepted arm64 entry, targets arm64-ios exactly or with a numeric
version only or archs arm64 exactly, appears at file level or in any section in any placement
form the gate can see, flow, block sequence, wrapped, quoted, nested, or mixed, when no block
is ambiguous in a way the parser records, and when no targets or archs key is stated in an
unread form at file level or in any block, scalar, block scalar, nested, mixed, mapping, or
empty included, whatever that unread value may name. A placement key this parser cannot read is
not evidence that arm64 is absent. Repair30 makes that accounting whole: every placement key
the gate can see, every dash block in every section, and every section line is readable
evidence, non placement content read whole, or blocking evidence, and silence never speaks
for a record a caller dropped. A flow placement list is readable only when its own bracket
closed it outside any quote, every item is a token the grammar reads whole, an alias item
included as unread, and nothing but a separator or its container close stands after it. An
other section block the grammar cannot place whole stops the fallback, a clean flow mapping
block and a scalar sequence item read whole beside it, a duplicated known key in a flow
mapping is ambiguous, dash content under a valued key blocks whatever it names, and an
unclosed stretch blocks. Adding malformed content can never make the gate more permissive.
Repair31 extends that one invariant over the document, not only over the blocks the collectors
recognize: every line and every node of a fallback candidate is accounted exactly once as
readable evidence, non placement content read whole, or blocking evidence, section bodies
whether or not a dash ever arrives, tab indentation blocking rather than invisible, every key
token read whole with an alias, merge, escape, spaced, tight, anchored, tagged, or explicit
key unread, no decoder added, every flow root closed whole with its children accounted in the
one scan, valued key continuations, unknown key subtrees traversed however deep, and ambiguity
one judgment over every block and flow mapping. Plain prose is prose only while its deeper lines
are bare plain lines stating no structure in the shared classification; block and quoted scalar
bodies stay scalar text. Removing a later dash can never make blocked lines clean.
Repair32 finishes that accounting as the one judgment, after both repair31 audits. The older
other section collector adds no blocking record and no content before a dash, first dash
column, or later dash state decides eligibility; other sections reach the decision only
through the document accounting and the census placement evidence beside it, exports and
reexports keeping the existing plain refusal grammar. A block sequence standing as the value
of an accounted key is that key's value at every nesting, so flow and block sequence spellings
of the same clean mapping or subtree answer alike, while stray content, mapping beside dash
blocks at the same level, and every blocked sibling block on their own lines in the accounting.
A plain scalar is read whole only when no mapping indicator stands anywhere in it, by the one
shared colon rule: a colon with separation after it, a colon at the text end after comment
stripping, a colon before a separator or a container or quote opener or close, or a colon with
separation before it, whatever it names and in a valued key, body, item, continuation, or
flow scalar alike. A tight colon followed immediately by an ordinary scalar character, a URL,
a time or ratio, and a tight colon word included, and brackets holding no such indicator stay
scalar text. Plain prose is prose only while none of its lines, the valued key line included,
states structure; comments and block and quoted scalar bodies are not plain scalars and no
structural meaning is read from them.
Comments and prose stay non evidence: arm64 in a comment, in
install name prose, inside another key's scalar, in a quoted list fake, or as a symbol name
stops nothing and loads nothing. A document stating arm64 anywhere gate visible keeps the old
strict rule whole, clean readable arm64 blocks included, so an arm64e specific block beside an
arm64 block still contributes nothing, and evidence in one document neither poisons nor lends
eligibility to the next.
arm64e.x1-ios never places alone, because x1 needs newer hardware and no evidence says an
arm64 app links an x1 only interface; versioned arm64e, archs arm64e, simulator, Mac Catalyst,
macOS, watchOS, tvOS, x86, and every other spelling contribute nothing. File level placement
is still never inherited: the block must restate arm64e-ios itself. No allowlist, skipped
library, sentinel special case, or symbol exception is added, sentinels still fail closed, and
a symbol no placed block states still fails. The census counts fallback blocks placed.

Usage: check_ipa_symbols.py path/to/App.ipa [--sdk /path/to/iPhoneOS.sdk] [--report out.txt]
Needs macOS tools: nm, file (both ship with Xcode). Exit code 0 means clear, 1 means unresolved symbols
or a gate failure.

Fail closed, never vacuous: the archive must hold exactly one app in any letter case (.APP counts, a
nested .appex does not), Payload/LabelLeaf.app, with a nonempty Info.plist and a nonempty LabelLeaf
executable inside that same app. The plist is parsed, not just sized: CFBundleExecutable must name
LabelLeaf, the bundle identifier must be the app's, and UIDeviceFamily must be exactly the integer
list [1] on the finished IPA. That executable must be Mach-O. At least one Mach-O binary (the executable itself) is required. The SDK must exist,
hold text stubs, and yield nonempty export lists. Every binary must yield nonempty nm output for
defined and for undefined symbols, at least one parsed defined symbol, and at least one parsed
undefined line (weak lines count as parsed there, never as strong evidence). The whole app must
yield at least one strong undefined symbol. A nonblank nm line that is neither the exact header for
the binary being read nor a recognized nm -m symbol line fails the gate, so changed tool output or
a parser miss can never read as no symbols. Duplicate archive names fail too.
"""
import argparse, collections, copy, math, os, plistlib, re, subprocess, sys, tempfile, time, zipfile

_STATE = {}

WATCH = '_OBJC_CLASS_$_RCTStatusBarAppearance'

# Repair19, the SDK self test. Every iPhoneOS SDK an iOS app links against exports these: the
# Objective C runtime (libobjc), the C library (libSystem, libsystem_c), the Swift runtime
# (libswiftCore), and Foundation. A loaded SDK set missing any one of them is the stub parser not
# reading that SDK, and the check stops there as an SDK parser failure, before any app symbol is
# resolved. These names are a self test of the parser, never an allowlist: nothing here resolves
# an app reference that the loaded SDK lists do not hold.
SDK_SENTINELS = ('_objc_msgSend', '_strlen', '_swift_once', '_OBJC_CLASS_$_NSString')

# The stubs the census names by yield, by file name, grouped by what they are.
SENTINEL_STUBS = (
    ('Foundation', ('Foundation.tbd',)),
    ('libobjc', ('libobjc.tbd', 'libobjc.A.tbd')),
    ('libSystem', ('libSystem.tbd', 'libSystem.B.tbd', 'libsystem_c.tbd')),
    ('libswiftCore', ('libswiftCore.tbd',)),
    ('UIKit', ('UIKit.tbd',)),
)

# Repair19: arm64-ios carrying only a numeric version, one to three ASCII number parts. Nothing
# else rides on it: arm64e, armv7, x86_64, a simulator, Mac Catalyst, and macOS spellings, a
# versioned simulator or macabi suffix included, fail this exact match.
_VERSIONED_ARM64_IOS = re.compile(r'arm64-ios[0-9]+(?:\.[0-9]+){0,2}')


def _target_places(entry):
    """True for the exact targets entry arm64-ios, or arm64-ios carrying only a numeric version."""
    return entry == 'arm64-ios' or _VERSIONED_ARM64_IOS.fullmatch(entry) is not None


def _entry_places(key, entry):
    """One placement entry, read for its own key: targets by the rule above, archs exactly arm64."""
    return _target_places(entry) if key == 'targets' else entry == 'arm64'


def _placement_unread(info):
    """Repair29: a targets or archs key in a form the block parser contributed nothing from."""
    return any(k in ("targets", "archs") and form.endswith("contributed nothing")
               for k, form in info.get("forms", ()))


def _arm64e_document(version, file_entries, block_lists, block_infos=(), evidence=()):
    """Repair28, decided whole in repair29 and accounted whole in repair30, over every line and node in repair31, and in one judgment in repair32.

    One decision per document, from all gate visible evidence for that document: the parsed
    file level entries, the surviving parsed exports and reexports lists, the parser info
    record of every block the parser can place in any section, and the census placement scan
    evidence for that one document, its (entry or unread, key, entry) records. Tbd-version 4
    and parsed file level targets holding arm64e-ios exactly are owed first. Any accepted
    arm64 entry anywhere that evidence reads it, file level and every section, undefineds and
    reexported libraries included, in every placement form the gate can see, any recorded
    ambiguity, any targets or archs key stated in an unread form at file level or in any
    block, and any blocking record, an unplaceable other section block, dash content under a
    valued key, an ambiguous mapping, an unclosed stretch, tab indentation, an unread key
    token or flow root, a no dash section, a valued continuation, a plain scalar holding a
    mapping indicator anywhere in it, or a nested subtree line no account consumed, answers
    False, whatever
    an unread value may name. Order never matters. Comments and
    prose reach none of this evidence, so they stay non evidence. A document answering False
    keeps the strict arm64 rule whole, clean readable arm64 blocks included."""
    if version != "4" or ("targets", "arm64e-ios") not in file_entries:
        return False
    if any(_entry_places(k, e) for k, e in file_entries):
        return False
    if any(_entry_places(k, e) for lists in block_lists
           for k, entries in lists if k in ("targets", "archs") for e in entries):
        return False
    if any(info.get("ambiguous") or _placement_unread(info) for info in block_infos):
        return False
    return not any(kind != "entry" or _entry_places(k, e) for kind, k, e in evidence)


def _arm64e_block_places(lists, info=None):
    """Repair28: targets the block's only placement key, holding arm64e-ios exactly.

    Repair29 counts that key from the placement keys present in the parser info record when
    one is given, never from surviving lists alone, so an unread archs key beside a clean
    targets list means targets is not the only placement key. The one readable targets list
    must hold arm64e-ios exactly. arm64e.x1-ios may ride beside it, as the real census pairs
    them, and never places alone. A versioned arm64e spelling, an archs list, and every other
    platform or architecture answer False."""
    placement = [(k, entries) for k, entries in lists if k in ("targets", "archs")]
    keys = (set(info.get("placement_keys", ())) if info is not None
            else {k for k, _ in placement})
    return (keys == {"targets"} and len(placement) == 1 and placement[0][0] == "targets"
            and "arm64e-ios" in placement[0][1])


# Time bounds, both fail closed. A tool or a whole check that runs out of time is a failure
# with a report, never a pass, never a partial read, and never a silent job timeout with no
# artifact. The bounds may be shortened for a test; no spelling removes or lengthens them.
# Repair17: the deadline is a hard wall for this process, not a checkpoint a final tool can
# cross into CLEAR. Every tool timeout is capped at the time remaining, a tool is never
# launched with no time remaining, the deadline is read again after every tool returns, after
# extraction, after each file, binary, and stub phase below, and immediately before CLEAR and
# before any success return.
TOOL_TIMEOUT_SECONDS = 180
OVERALL_DEADLINE_SECONDS = 1200


def _bound(value, ceiling, what):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 0 < value <= ceiling:
        raise SystemExit(f'FAIL CLOSED: the {what} bound {value!r} is not a positive number of seconds at or under {ceiling}')
    return value


def _check_deadline(where):
    deadline = _STATE.get('deadline')
    if deadline is not None and time.monotonic() >= deadline:
        raise SystemExit(
            f'FAIL CLOSED: the symbol check ran past its overall time bound at {where}; '
            'a check that did not finish makes no symbol claim for this artifact'
        )


def run(cmd, timeout=TOOL_TIMEOUT_SECONDS):
    # Fail closed: a tool that exits non-zero must not read as empty output, or a failing nm
    # would leave no undefined symbols and the check would clear a build it never read. One
    # process per binary or file, never one per symbol, its stdin closed so no tool can sit
    # waiting on input, and a hard time bound whose expiry fails, exactly like a non-zero exit.
    _bound(timeout, TOOL_TIMEOUT_SECONDS, 'tool time')
    _check_deadline(f'running {cmd[0]}')
    # Cap the tool at the time actually remaining, so a tool started just before the overall
    # deadline cannot run its full tool bound past it. No time remaining never launches a tool:
    # the check above already refuses at or past the deadline, and this refuses the same
    # boundary on the remaining time itself.
    effective = timeout
    deadline = _STATE.get('deadline')
    if deadline is not None:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            _check_deadline(f'running {cmd[0]}')
            raise SystemExit('FAIL CLOSED: no time remains in the overall time bound; no tool was run')
        effective = min(timeout, remaining)
    try:
        done = subprocess.run(cmd, capture_output=True, text=True, errors='replace',
                              stdin=subprocess.DEVNULL, timeout=effective)
    except subprocess.TimeoutExpired:
        raise SystemExit(
            f'FAIL CLOSED: {cmd[0]} did not finish within {effective} seconds; '
            'a timed out tool read nothing and clears nothing'
        )
    except OSError as err:
        raise SystemExit(f'FAIL CLOSED: {cmd[0]} could not be run at all: {err}')
    # After the tool returns, before its output is read as evidence. A valid looking answer
    # that arrived at or past the deadline is a timed out check, never a pass.
    _check_deadline(f'after {cmd[0]} returned')
    if done.returncode != 0:
        raise SystemExit(f'FAIL CLOSED: {cmd[0]} exited {done.returncode}: {done.stderr.strip()}')
    return done.stdout


def is_macho(path):
    out = run(['file', '-b', path])
    if not out.strip():
        raise SystemExit(f'FAIL CLOSED: file printed nothing for {path}; empty tool output is not evidence')
    return 'Mach-O' in out


# One nm -m symbol line: an optional address, a parenthesized descriptor (a section, undefined,
# prebound undefined, common, absolute, or indirect), bracket attributes where nm prints them,
# before the kind as in the ordinary executable header line
#   0000000100000000 (__TEXT,__text) [referenced dynamically] external __mh_execute_header
# and also tolerated after the kind, optional weak or private, external or non-external, the
# symbol, the non-external (was a private external) note nm prints for a hidden symbol
# (parsed, and never counted as a defined external, because the loader cannot bind it),
# and an optional trailing source library, flat namespace or dynamically looked up note,
# or indirect target. Anything else nonblank is refused by _symbol_lines, never skipped.
_ATTRS = r"(?:\[[^\]]+\]\s+)*"
_SYMBOL = re.compile(
    r"^\s*(?:[0-9a-fA-F]+\s+)?\((?P<where>[^)]*)\)\s+" + _ATTRS +
    r"(?:(?P<weak>weak\s+)" + _ATTRS + r"(?:private\s+)?|(?:private\s+)(?P<weak2>weak\s+)?)?" + _ATTRS +
    r"(?P<kind>external|non-external)(?P<was> \(was a private external\))?\s+" + _ATTRS + r"(?P<sym>\S+)"
    r"(?:\s+\(from (?P<lib>[^)]+)\)|\s+\((?P<special>flat namespace|dynamically looked up)\)|\s+\(for \S+\))?\s*$"
)


def _symbol_lines(nm_text, path=None, what="nm"):
    """Parsed nm -m symbol lines. Empty output, or any unrecognized nonblank line, fails closed."""
    if not nm_text.strip():
        raise SystemExit(f"FAIL CLOSED: {what} printed nothing for {path or 'a binary'}; empty tool output is not evidence")
    out = []
    for line in nm_text.splitlines():
        if not line.strip():
            continue
        if path is not None and line.strip() in (f"{path}:", f"{path} (for architecture arm64):"):
            continue
        m = _SYMBOL.match(line)
        if m and m.group("was") and m.group("kind") != "non-external":
            m = None
        if not m:
            raise SystemExit(
                f"FAIL CLOSED: unrecognized {what} output line for {path or 'a binary'}: {line.strip()!r}; "
                "refusing to read unparsed tool output as no symbols"
            )
        out.append(m)
    if not out:
        raise SystemExit(f"FAIL CLOSED: {what} printed no symbol lines for {path or 'a binary'}")
    return out


def parse_defined(nm_text, path=None):
    """Names defined by a binary from `nm -m -g -U` output. Unrecognized or empty output fails closed."""
    out = set()
    for m in _symbol_lines(nm_text, path, "nm defined"):
        if m.group("where") in ("undefined", "prebound undefined"):
            raise SystemExit(f"FAIL CLOSED: nm defined output for {path or 'a binary'} holds an undefined line")
        if m.group("kind") == "external":
            out.add(m.group("sym"))
    return out


def parse_undefined(nm_text, path=None):
    """(symbol, library or None, weak) for undefined symbols from `nm -m -u` output.

    Weak references are returned flagged, so a binary whose only undefined lines are weak still
    shows parsed evidence, while the caller examines strong references only. Unrecognized or
    empty output, or a defined line in undefined output, fails closed.
    """
    out = []
    for m in _symbol_lines(nm_text, path, "nm undefined"):
        # A common symbol is a definition the linker allocates, not a launch reference, and nm
        # may list it beside undefined symbols. It is recognized and set aside, never counted.
        if m.group("where") == "common":
            continue
        if m.group("where") not in ("undefined", "prebound undefined"):
            raise SystemExit(f"FAIL CLOSED: nm undefined output for {path or 'a binary'} holds a defined line")
        if m.group("kind") != "external":
            # A launch reference the loader binds is external. A non-external undefined line,
            # the hidden symbol note included, is a shape this parser refuses plainly instead
            # of resolving it as a strong reference or skipping it as no evidence.
            raise SystemExit(f"FAIL CLOSED: nm undefined output for {path or 'a binary'} holds a non-external undefined line")
        out.append((m.group("sym"), m.group("lib") or m.group("special"), bool(m.group("weak") or m.group("weak2"))))
    return out


_TBD_KEYS = (
    "targets", "archs", "weak-symbols", "thread-local-symbols", "weak-objc-classes",
    "objc-weak-classes", "objc-classes", "objc-ivars", "objc-eh-types", "symbols",
)


def _skip_quoted(text, i):
    quote, i = text[i], i + 1
    while i < len(text):
        if quote == '"' and text[i] == "\\":
            i += 2
            continue
        if quote == "'" and text[i:i + 2] == "''":
            i += 2
            continue
        if text[i] == quote:
            return i + 1
        i += 1
    return len(text)


class _FlowContext:
    """The one structural quote context for flow text, repair24, fed once, left to right.

    Every reader that scans flow text uses this context: comment stripping, flow openness,
    balanced bracket reading, flow list entry splitting, and the census flow state machine,
    its plain token reader included. The context holds flow depth, whether a boundary stands,
    whether a complex key mark was already read for the key at that boundary, node properties,
    and quoted scalar state. A boundary is the start of the text or the place after an opener,
    a comma, a mapping colon, a dash indicator with its separation, or a complex key mark.
    An anchor or tag at a boundary, a verbatim tag included, is a node property and leaves
    the boundary standing. A complex key mark counts only inside a flow container, at a
    boundary, with no mark already read for that key, and with no second mark tight against
    it; flow context asks no following separation of it. A quote opens at the token starts
    it always opened at, and tight against such a mark. A question mark inside a plain token,
    joined to the token before it, doubled, standing as a second mark, in quotes, in a node
    property, or where no boundary stands is token text, so it opens no quote. A dash still
    counts only with the separation YAML requires, and a colon only in a real mapping
    indicator position; each is decided when the character after it is known, so text fed a
    line at a time answers as the whole text does. Repair16 measured why the openness reading
    is incremental: rejoining and rescanning a wrapped list on every line cost its lines
    times its length. This context holds that state once, a backslash inside a double quoted
    scalar consuming the next character and a doubled single quote staying inside its scalar,
    a quote standing last on a line included. Repair27 decides openness from that quote state
    itself, never from the previous character: the one pending single quote is the only quote
    state that may already have closed its scalar, because only an adjacent second single
    quote can turn it into doubled text and a line break is not adjacent, while an opening
    quote, a doubled single quote, an escaped double quote, a trailing backslash, and every
    other unterminated quoted scalar are open whatever character stood last. A double quote
    that closes clears the state at once, an escaped backslash before it included. Nothing is
    sampled or skipped."""

    __slots__ = ("depth", "boundary", "explicit", "prev", "quote", "backslash",
                 "single_pending", "pending", "property", "property_bang", "verbatim")

    def __init__(self, depth=0, prev=None):
        self.depth, self.boundary, self.explicit, self.prev = depth, True, False, prev
        self.quote, self.pending = None, None
        self.backslash = self.single_pending = False
        self.property = self.property_bang = self.verbatim = False

    @staticmethod
    def quote_opens(prev, boundary):
        """A quote opens a YAML quoted scalar only at a token start: the start of the text,
        after separation or a flow character, or tight against a complex key mark, which is
        the one boundary whose last character is a question mark. An apostrophe inside an
        unquoted word opens nothing."""
        return prev is None or prev in " \t[,:{-\n" or (boundary and prev == "?")

    def quote_starts(self):
        return self.quote_opens(self.prev, self.boundary)

    @staticmethod
    def colon_is_indicator(prev, following):
        """Separation or a flow character after a colon, or separation before it. A tight
        colon between word parts is inside the plain token."""
        return (following is None or following in " \t\n,[]{}"
                or (prev is not None and prev in " \t\n"))

    def dash_is_indicator(self, following):
        return self.boundary and (following is None or following in " \t\n,]}")

    def mark_is_indicator(self, following):
        return self.depth > 0 and self.boundary and not self.explicit and following != "?"

    def separated(self):
        self.boundary, self.explicit = True, False

    def opened(self):
        self.depth += 1
        self.separated()

    def closed(self):
        self.depth = max(0, self.depth - 1)  # a closer with nothing open closes nothing
        self.token()

    def token(self):
        self.boundary, self.explicit = False, False

    def marked(self):
        self.boundary, self.explicit = True, True

    def _resolve(self, following):
        # A colon, dash, or question mark is decided by the character after it, in the
        # context that stood when it was read, which nothing has changed since.
        if self.pending is None:
            return
        c, prev = self.pending
        self.pending = None
        if c == ":":
            if self.colon_is_indicator(prev, following):
                self.separated()
            else:
                self.boundary = False
        elif c == "-":
            if self.dash_is_indicator(following):
                self.separated()
            else:
                self.boundary = False
        elif self.mark_is_indicator(following):
            self.marked()
        else:
            self.boundary = False

    def feed_char(self, c):
        """One character. The character itself when it is flow structure outside quotes and
        node properties, an opener, a closer, or a comma, else None."""
        if self.single_pending:
            self.single_pending = False
            if c == "'":
                self.prev = c  # a doubled single quote, still inside its scalar
                return None
            self.quote = None  # the pending quote closed it; this character stands outside
        if self.quote is not None:
            if self.backslash:
                self.backslash = False
            elif self.quote == '"' and c == "\\":
                self.backslash = True
            elif c == self.quote == "'":
                self.single_pending = True  # closes, unless the next character doubles it
            elif c == self.quote:
                self.quote = None
            self.prev = c
            return None
        self._resolve(c)
        if self.property:
            if self.verbatim:
                if c == ">":
                    self.verbatim = False
                self.prev = c
                return None
            if self.property_bang and c == "<":
                self.verbatim, self.property_bang, self.prev = True, False, c
                return None
            self.property_bang = False
            if c not in " \t\n,[]{}":
                self.prev = c  # anchor or tag text, a quote or question mark in it included
                return None
            self.property = False
        if c in "'\"" and self.quote_starts():
            self.quote = c
            self.token()
        elif c in "[{":
            self.opened()
            self.prev = c
            return c
        elif c in "]}":
            self.closed()
            self.prev = c
            return c
        elif c == ",":
            self.separated()
            self.prev = c
            return c
        elif c in " \t\n":
            pass
        elif c in ":-?":
            self.pending = (c, self.prev)
        elif self.boundary and c in "&!":
            self.property, self.property_bang = True, c == "!"
        else:
            self.boundary = False
        self.prev = c
        return None

    def feed(self, text):
        for c in text:
            self.feed_char(c)

    def quote_is_open(self):
        """The one quote openness decision, repair27, from quote state itself. A pending
        single quote has closed its scalar unless the very next character doubles it, and
        every caller asks where a line break, the end of the text, or the hash under test
        stands next, never an adjacent quote. Every other set quote state is still inside its
        scalar: an opening quote standing last, doubled single quote text, escaped double quote text, a
        trailing backslash, and ordinary unterminated text alike. The previous character
        decides nothing here, because it equals the quote in the closed and the open cases
        alike."""
        return self.quote is not None and not self.single_pending

    def is_open(self):
        return self.quote_is_open() or self.depth > 0


def _skip_bracket(text, i):
    """Past a balanced flow list, quoted text and all, or the end of the text, through the
    one flow context above."""
    context, depth = _FlowContext(), 0
    while i < len(text):
        structural = context.feed_char(text[i])
        i += 1
        if structural == "[":
            depth += 1
        elif structural == "]":
            depth -= 1
            if depth == 0:
                return i
    return len(text)


def _flow_open(text):
    """True while a flow list or mapping or a quoted scalar is still open outside quotes."""
    scan = _FlowContext()
    scan.feed(text)
    return scan.is_open()


def _flow_list_entries(text):
    """(entries, nested) when the value text is one flow list with nothing after its closing
    bracket, else None. Entries split on commas outside quotes, a quoted entry unquoted, empty
    entries dropped; nested is true when an unquoted list or mapping opener stands inside, and
    such a list contributes nothing. This is the repair18 flow list reading, factored out
    unchanged so the census can read a file level placement list by the same words."""
    if not text.startswith("["):
        return None
    end = _skip_bracket(text, 0)
    if end > len(text) or text[end - 1:end] != "]" or text[end:].strip():
        return None
    body = text[1:end - 1]
    entries, cur, nested = [], "", False
    if "'" not in body and '"' not in body and "!<" not in body:
        # No quote and no verbatim tag anywhere: the loop below could only split on commas
        # and note a nested opener, so that is what is done, whole, with no entry read any
        # differently. An anchor or other tag holds no comma or opener of its own.
        entries, nested, cur = body.split(","), "[" in body or "{" in body, None
    else:
        # The body stands inside its list, so the one flow context starts at that depth,
        # at a boundary, with the opener before it.
        context = _FlowContext(1, "[")
        for c in body:
            structural = context.feed_char(c)
            if structural in ("[", "{"):
                nested = True
            if structural == ",":
                entries.append(cur)
                cur = ""
            else:
                cur += c
    if cur is not None:
        entries.append(cur)
    clean = []
    for e in entries:
        e = e.strip()
        if len(e) >= 2 and e[0] == e[-1] and e[0] in "'\"":
            e = e[1:-1].replace("''", "'") if e[0] == "'" else e[1:-1]
        if e:
            clean.append(e)
    return clean, nested


_UNCLOSED = object()


def _quoted_item(t):
    """The unquoted text of t when t is exactly one closed quoted scalar; None when a closed
    scalar has anything after it; _UNCLOSED when the scalar never closes on its line. The same
    unquoting as a flow list entry: a doubled single quote is one quote, and a double quoted
    scalar keeps its text as written."""
    q, i = t[0], 1
    while i < len(t):
        if q == '"' and t[i] == "\\":
            i += 2
            continue
        if q == "'" and t[i:i + 2] == "''":
            i += 2
            continue
        if t[i] == q:
            if t[i + 1:].strip():
                return None
            inner = t[1:i]
            return inner.replace("''", "'") if q == "'" else inner
        i += 1
    return _UNCLOSED


def _block_sequence_entries(raw):
    """(entries, mixed) for a known key whose value is a block sequence, or None to refuse.

    Repair19. The raw lines are every line the key consumed, all deeper than the key column.
    The first fixes the item column, and every line at that column must be a dash item there; a
    line between the key and the item column, a tab in any indentation, an anchor, tag, or alias
    item, and a quoted item that never closes refuse the whole stub, exactly as the same shapes
    refuse in a flow value. An item is one plain token or one closed quoted scalar, unquoted as a
    flow entry is, an empty quoted item dropped as an empty flow entry is. Anything else in any
    item, an empty item, a nested sequence, mapping, or flow list, a token holding a space, comma,
    or bracket, a mapping key, a scalar running onto deeper lines, or anything after a closed
    quote, makes the whole list contribute nothing, the block sequence form of a nested flow
    list. Comments were stripped before this, as for every stub line."""
    col, items, mixed = None, [], False
    for line in raw:
        lead = line[:len(line) - len(line.lstrip(" \t"))]
        if "\t" in lead:
            return None
        if col is None:
            col = len(lead)
        stripped = line.strip()
        if len(lead) == col:
            m = re.match(r"^-(?:[ \t]+(.*))?$", stripped)
            if not m:
                return None
            items.append((m.group(1) or "").strip())
        elif len(lead) > col:
            mixed = True
        else:
            return None
    entries = []
    for t in items:
        if t[:1] in ("&", "!", "*"):
            return None
        if not t:
            mixed = True
        elif t[0] in "'\"":
            value = _quoted_item(t)
            if value is _UNCLOSED:
                return None
            if value is None:
                mixed = True
            elif value:
                entries.append(value)
        elif t[0] in "[]{},#|>%@`?:-" or t.endswith(":") or any(c in t for c in " \t,[]{}"):
            mixed = True
        else:
            entries.append(t)
    return entries, mixed


def _tbd_lists(block, info=None):
    """The known lists of one block, from keys at the block's own indentation only.

    This is the tapi shape, read line by line, never a regex over the block text and never a
    general YAML parser. The dash line fixes the key column. A known key there contributes only
    when its value is one flow list, wrapped lines included, with nothing after its closing
    bracket and no nested unquoted list inside, entries split on commas outside quotes; or,
    repair19 and repair20, when its value is a block sequence indented under it or at its own
    column whose every item is one plain token or one closed quoted scalar (see
    _block_sequence_entries). Every other key is skipped
    with its whole value: a quoted or plain scalar, tight spelling included, a flow mapping, a
    block scalar, and a nested mapping each consume their continuation and more indented lines,
    so a symbols or targets list inside any of them exports and places nothing. A duplicated
    known key makes the block ambiguous and it contributes nothing, second symbols and second
    targets alike, in either list form, the rest of the block still placed line by line first.
    A block that is not a mapping at its dash, a flow mapping included, refuses. Quoted strings
    spelling out a list stay string text. Repair20: a block sequence at the key's own column,
    the ordinary YAML spelling where the dash items stand at the key column, is that key's
    value under exactly the indented sequence rules, for a known key and for a skipped other
    key alike; it ends at the next key at that column, and a dash line after a stated value is
    still a stray line. None, not an
    empty block, is a line this grammar cannot place at all, a stray, quoted key, flow mapping
    block, unclosed flow or quoted value, or content deeper than a closed flow or quoted value
    included: the caller refuses the whole stub by name, so an unrecognized section spelling
    appended to a block can never spoil only that block and let the dash lines after it inherit
    exports. When info is given, the census notes go in it: each known key with the form its
    value took, other key names, placement keys present in any form, and the ambiguous flag.
    Notes never change what is read."""
    lines = [line for line in block if line.strip()]
    if not lines:
        return []
    dash = re.match(r"^(\s*)-(\s+)(.*)$", lines[0]) or re.match(r"^(\s*)-()\s*$", lines[0])
    if not dash:
        return None
    if len(dash.groups()) == 3 and dash.group(3):
        key_indent = len(dash.group(1)) + 1 + len(dash.group(2))
        lines[0] = " " * key_indent + dash.group(3)
    else:
        lines = lines[1:]
        if not lines:
            return []
        key_indent = len(lines[0]) - len(lines[0].lstrip(" "))
    lists, seen, i, ambiguous = [], set(), 0, False
    forms = info.setdefault("forms", []) if info is not None else None
    while i < len(lines):
        line = lines[i]
        indent = len(line) - len(line.lstrip(" "))
        m = re.match(r"^([A-Za-z_][A-Za-z0-9_-]*):(?:\s+(.*))?$", line[key_indent:]) if indent == key_indent else None
        if not m:
            # A stray or deeper line no key consumed: not the tapi mapping this parser reads,
            # and the whole stub refuses rather than a guessed part of it being read.
            return None
        key, value = m.group(1), (m.group(2) or "").strip()
        if value[:1] in ('&', '!', '*'):
            return None  # an anchor, tag, or alias is no tapi block value
        i += 1
        parts = [value]
        raw = []
        # Repair26: the one shared classification decides this value before any text reaches
        # the flow machine, exactly as in comment stripping and the census. Plain block text,
        # nested and multiline included, opens no flow depth and no quote here. A block scalar
        # on the line after its key answers to the key. An open flow or quoted stretch is fed
        # once, line by line, under the one recovery decision, and a stretch that never closes
        # in its own text refuses the stub.
        classified = _classify_block_line(line)
        block_scalar = classified["value_kind"] == "scalar"
        key_column = False

        def deeper(text):
            return len(text) - len(text.lstrip(" ")) > key_indent

        def take_open(context, opened):
            nonlocal i
            if not context.is_open():
                return True

            def feed(text):
                context.feed("\n" + text.strip())
                return text.strip()

            i, span, unclosed = _open_stretch(lines, i, context, opened, feed)
            parts.extend(span)
            raw.extend(span)
            return not unclosed

        if block_scalar:
            while i < len(lines) and deeper(lines[i]):
                raw.append(lines[i])
                parts.append(lines[i].strip())
                i += 1
        elif classified["value_kind"] in ("flow", "quoted"):
            context = _FlowContext()
            context.feed(value)
            if not take_open(context, key_indent):
                return None  # an unclosed flow or quoted value places nothing after it
            if i < len(lines) and deeper(lines[i]):
                return None  # content under a closed flow or quoted value is no continuation
        elif classified["value_kind"] == "plain":
            while i < len(lines) and deeper(lines[i]):
                raw.append(lines[i])
                parts.append(lines[i].strip())
                i += 1
        else:
            # Repair20: a block sequence at the key's own column, and repair26, a scalar, flow,
            # or quoted node on a following line, read in structure before nested block lines.
            key_column = bool(i < len(lines)
                              and re.match(r"^ {%d}-(?:\s|$)" % key_indent, lines[i]))
            following = None if key_column else _following_node(lines, i, key_indent)
            if following is not None and (following[1]["value_kind"] == "scalar"
                                          or following[1]["indent"] > key_indent):
                at, node, props = following
                if props:
                    return None  # an anchor or tag is no tapi block value, on any line
                i = at + 1
                parts.append(lines[at].strip())
                raw.append(lines[at])
                if node["value_kind"] == "scalar":
                    block_scalar = True
                    while i < len(lines) and deeper(lines[i]):
                        raw.append(lines[i])
                        parts.append(lines[i].strip())
                        i += 1
                else:
                    context = _FlowContext()
                    context.feed(lines[at].strip())
                    if not take_open(context, node["indent"]):
                        return None
                    if i < len(lines) and deeper(lines[i]):
                        return None
            elif key_column or (i < len(lines) and deeper(lines[i])):
                def included(text):
                    return deeper(text) or bool(key_column and re.match(
                        r"^ {%d}-(?:\s|$)" % key_indent, text))

                start = i
                i, unclosed = _block_span(lines, i, included)
                if unclosed:
                    return None
                raw = lines[start:i]
                parts.extend(text.strip() for text in raw)
        if key not in _TBD_KEYS:
            if info is not None:
                info.setdefault("other_keys", []).append(key)
            continue
        if key in seen:
            ambiguous = True  # still place every later line before contributing nothing
            if info is not None:
                # Repair30: the record carries the ambiguity now, before any later line this
                # grammar cannot place can return None, so no caller can lose it with a record.
                info["ambiguous"] = True
        seen.add(key)
        if info is not None and key in ("targets", "archs"):
            info.setdefault("placement_keys", set()).add(key)
        text = "\n".join(parts).strip()
        if block_scalar:
            if forms is not None:
                forms.append((key, "block scalar, contributed nothing"))
            continue
        if not value and raw and re.match(r"^-(?:\s|$)", raw[0].strip()):
            # Repair19: a block sequence indented under its key, read by the strict item
            # grammar above. A refusal there refuses the stub; a mixed list contributes nothing.
            got = _block_sequence_entries(raw)
            if got is None:
                return None
            entries, mixed = got
            form = "block sequence at the key column" if key_column else "block sequence"
            if mixed:
                if forms is not None:
                    forms.append((key, form + ", nested or mixed, contributed nothing"))
                continue
            lists.append((key, entries))
            if forms is not None:
                forms.append((key, form))
            continue
        parsed = _flow_list_entries(text)
        if parsed is None:
            if forms is not None:
                forms.append((key, "empty value, contributed nothing" if not text else
                              "scalar, mapping, or text after a list, contributed nothing"))
            continue
        clean, nested = parsed
        if nested:
            if forms is not None:
                forms.append((key, "flow list, nested, contributed nothing"))
            continue
        lists.append((key, clean))
        if forms is not None:
            forms.append((key, "flow list, wrapped" if len(parts) > 1 else "flow list"))
    if info is not None:
        info["ambiguous"] = ambiguous
    return [] if ambiguous else lists


def _comment_cut(line, pos=0):
    """The comment start at or after pos in block text, or the line end. A hash counts only
    separated, at the line start, or standing where a node was owed after separation, so a
    tight hash inside a plain key or token stays text. Callers hand this only text whose
    quoted and flow stretches have already been decided in structure, never a line whole."""
    for i in range(pos, len(line)):
        if line[i] == "#" and (i == 0 or i == pos or line[i - 1] in " \t"):
            return i
    return len(line)


def _feed_comment_line(context, line, pos=0):
    """One line of an already decided flow or quoted stretch, through the one flow context:
    a separated hash outside a quoted scalar cuts a comment, a hash inside one is text, and
    the line break itself is fed, so quote, backslash, doubled quote, depth, boundary, and
    pending indicator state all answer on the next line as they answer on one line."""
    cut = len(line)
    for i in range(pos, len(line)):
        if line[i] == "#" and not context.quote_is_open() and (i == 0 or line[i - 1] in " \t"):
            cut = i
            break
        context.feed_char(line[i])
    context.feed_char("\n")
    return line[:cut].rstrip()


def _block_properties(line, pos):
    """Past any anchor or tag node properties at pos, in structure, repair25. A verbatim
    tag holding a colon or comma, an anchor holding a tight hash or question mark, and both
    properties in either order are properties, never key, flow, or comment text."""
    found = _CENSUS_ANCHORS.match(line, pos)
    if found:
        return found.end()
    found = _CENSUS_PROPERTY_AT.match(line, pos)
    return found.end() if found and line[pos] in "&!" else pos


def _block_node(line, pos):
    """(stripped, context or None, scalar or not) for one block node at pos, repair25.

    The context is decided before any text reaches the flow machine. A flow container and a
    quoted scalar are the two nodes that carry a flow context, and it starts at the node
    itself, after its properties. A block scalar header is a header, a trailing comment
    included. Everything else is a plain or alias scalar: its brackets, braces, commas,
    colons, question marks, and quote characters are scalar text, an apostrophe in a token
    and a quote after separation inside the scalar included, and only its separated hash
    opens a comment."""
    pos = _block_properties(line, pos)
    while pos < len(line) and line[pos] in " \t":
        pos += 1
    if pos >= len(line) or line[pos] == "#":
        return line[:_comment_cut(line, pos)].rstrip(), None, False
    if line[pos] in "[{'\"":
        context = _FlowContext()
        return _feed_comment_line(context, line, pos), context, False
    header = re.match(r"[|>](?:[+-]?\d*|\d*[+-]?)(?=$|[ \t])", line[pos:])
    if header:
        rest = pos + header.end()
        while rest < len(line) and line[rest] in " \t":
            rest += 1
        if rest >= len(line) or line[rest] == "#":
            return line[:_comment_cut(line, pos)].rstrip(), None, True
    return line[:_comment_cut(line, pos)].rstrip(), None, False


def _node_kind(line, pos):
    """(kind, node position, properties or not) for one block node, repair26. Kind is empty,
    properties, flow, quoted, scalar, or plain. This is the one node decision every reader
    shares, so plain text, an alias included, never reaches the flow machine in any reader."""
    start = pos
    pos = _block_properties(line, pos)
    while pos < len(line) and line[pos] in " \t":
        pos += 1
    if pos >= len(line) or line[pos] == "#":
        return ("properties" if pos > start and line[start:pos].strip() else "empty"), pos, pos > start
    if line[pos] in "[{":
        return "flow", pos, pos > start
    if line[pos] in "'\"":
        return "quoted", pos, pos > start
    header = re.match(r"[|>](?:[+-]?\d*|\d*[+-]?)(?=$|[ \t])", line[pos:])
    if header:
        rest = pos + header.end()
        while rest < len(line) and line[rest] in " \t":
            rest += 1
        if rest >= len(line) or line[rest] == "#":
            return "scalar", pos, pos > start
    return "plain", pos, pos > start


def _classify_block_line(line):
    """The one shared block and flow classification of one block line, repair26.

    Comment stripping, the gate readers, and the census all read a line through this answer
    and through no key pattern or node rule of their own. It decides indentation, document
    markers, repeated dash items, explicit indicators, node properties, a quoted or plain
    simple key, its real mapping indicator, and whether the value or item node is empty,
    properties alone, flow, quoted, a block scalar header, or plain. A plain key runs to
    its real mapping indicator, the first colon with separation or the line end after it
    before any separated hash, so a bracket, brace, comma, tight colon, tight hash, or
    question mark in any combination is key text, a tight colon directly before a bracket,
    brace, or quote included. Only when a line states no real indicator at all does a tight
    colon before a flow or quote opener stand as the tight spelling this checker has always
    read, so that spelling is never taken for the indicator of a longer plain key. A quoted
    key is read quote aware and its colon may stand tight against its flow or quoted value.
    The owner column is the column a block scalar body, a following node, and deeper lines
    answer to: the mapping column for a mapping, the content column after the last dash for
    a dash mapping, and the last dash column for a dash node. A block complex key is marked
    explicit and stays unguessed in the census."""
    indent = len(line) - len(line.lstrip(" \t"))
    info = {"indent": indent, "structural": False, "dashes": 0, "last_dash": None,
            "explicit": False, "marker": False, "kind": "empty", "key": None,
            "key_pos": indent, "colon": None, "value_pos": len(line), "value_kind": "empty",
            "node_pos": indent, "content_pos": indent, "properties": False,
            "value_properties": False, "owner": indent, "tight": False}
    pos = indent
    if pos >= len(line) or line[pos] == "#":
        return info
    if indent == 0 and (line.startswith("%") or re.match(r"\.\.\.(?:[ \t]|$)", line)):
        info.update(kind="marker", marker=True, structural=True)
        return info
    if indent == 0 and re.match(r"---(?:[ \t]|$)", line):
        info.update(marker=True, structural=True)
        pos = 3
        while pos < len(line) and line[pos] in " \t":
            pos += 1
        if pos >= len(line) or line[pos] == "#":
            info["kind"] = "marker"
            return info
    while pos < len(line):
        following = line[pos + 1] if pos + 1 < len(line) else None
        if line[pos] == "-" and (following is None or following in " \t"):
            info["dashes"] += 1
            info["last_dash"] = pos
        elif line[pos] == "?" and (following is None or following in " \t[{'\""):
            info["explicit"] = True
        elif line[pos] == ":" and (following is None or following in " \t[{'\""):
            pos += 1
            while pos < len(line) and line[pos] in " \t":
                pos += 1
            kind, node, props = _node_kind(line, pos)
            info.update(kind="explicit value", structural=True, explicit=True, content_pos=pos,
                        value_pos=pos, value_kind=kind, node_pos=node, value_properties=props,
                        owner=info["last_dash"] if info["dashes"] else indent)
            return info
        else:
            break
        info["structural"] = True
        pos += 1
        while pos < len(line) and line[pos] in " \t":
            pos += 1
        if pos >= len(line) or line[pos] == "#":
            info.update(content_pos=pos, value_pos=pos, node_pos=pos,
                        owner=info["last_dash"] if info["dashes"] else indent)
            return info
    info["content_pos"] = pos
    key = _block_properties(line, pos)
    while key < len(line) and line[key] in " \t":
        key += 1
    info["key_pos"] = key
    info["properties"] = key > pos
    if key >= len(line) or line[key] == "#":
        info.update(value_kind="properties" if info["properties"] else "empty",
                    value_pos=pos, node_pos=key,
                    owner=info["last_dash"] if info["dashes"] else indent)
        return info
    colon, key_text = None, None
    if line[key] in "'\"":
        stop = _skip_quoted(line, key)
        if isinstance(_quoted_item(line[key:stop]), str):
            at = stop
            while at < len(line) and line[at] in " \t":
                at += 1
            if at < len(line) and line[at] == ":" and (
                    at + 1 >= len(line) or line[at + 1] in " \t[{'\""):
                colon, key_text = at, _quoted_item(line[key:stop])
    elif line[key] not in "[{":
        tight = None
        for i in range(key, len(line)):
            if line[i] == "#" and i > key and line[i - 1] in " \t":
                break
            if line[i] != ":":
                continue
            if i + 1 >= len(line) or line[i + 1] in " \t":
                colon = i
                break
            if tight is None and line[i + 1] in "[{'\"":
                tight = i
        if colon is None and tight is not None:
            colon, info["tight"] = tight, True
        if colon is not None:
            key_text = line[key:colon].strip(" \t")
    if colon is None:
        kind, node, props = _node_kind(line, pos)
        info.update(kind="node", value_pos=pos, value_kind=kind, node_pos=node,
                    value_properties=props,
                    owner=info["last_dash"] if info["dashes"] else indent)
        return info
    value = colon + 1
    while value < len(line) and line[value] in " \t":
        value += 1
    kind, node, props = _node_kind(line, value)
    info.update(kind="mapping", structural=True, key=key_text, colon=colon, value_pos=value,
                value_kind=kind, node_pos=node, value_properties=props,
                owner=pos if info["dashes"] else indent)
    return info


def _pending_owner(info):
    """The owner column owed a node on a following line, or None, repair26. A mapping or a
    dash or an explicit value stating nothing or node properties alone owes its node, and a
    block scalar header on the following line answers to this owner, never to its own line."""
    if info["value_kind"] not in ("empty", "properties"):
        return None
    if info["kind"] in ("mapping", "explicit value") or info["dashes"]:
        return info["owner"]
    return None


def _is_property_line(info):
    return (info["kind"] == "empty" and info["value_kind"] == "properties"
            and not info["dashes"] and not info["explicit"])


def _is_bare_node(info, kinds=("scalar", "flow", "quoted")):
    return (info["kind"] == "node" and info["value_kind"] in kinds
            and not info["dashes"] and not info["explicit"] and not info["marker"])


def _following_node(lines, i, owner, kinds=("scalar", "flow", "quoted")):
    """(header index, classification, properties or not) for a node stated on a following
    line, property lines before it included, or None, repair26. The node stands at or deeper
    than its owner, a scalar header at the owner column included."""
    j, props = i, False
    while j < len(lines):
        info = _classify_block_line(lines[j])
        if _is_property_line(info) and info["indent"] >= owner:
            props, j = True, j + 1
            continue
        if _is_bare_node(info, kinds) and info["indent"] >= owner:
            return j, info, props or info["value_properties"]
        return None
    return None


def _open_context(line, info):
    """The flow context a classified flow or quoted node opens, or None. Plain, scalar,
    empty, and property text opens nothing, in every reader."""
    if info["value_kind"] not in ("flow", "quoted"):
        return None
    context = _FlowContext()
    context.feed(line[info["node_pos"]:])
    return context


def _open_stretch(lines, i, context, opened, feed):
    """(next index, fed lines, unclosed or not) for one open flow or quoted stretch, repair26.

    The one recovery decision every reader shares. A document marker or directive bounds the
    stretch where it stands. The first block structure at or shallower than the opening line,
    a section, dash item, or mapping included, is remembered while the stretch stands open.
    A stretch still open at the end, and a stretch whose only close stands after a block
    scalar header in the structure it crossed, so the closing text is scalar body in that
    structure, gives the remembered boundary and everything after it back. A stretch that
    closes in its own text keeps every line it took, a key shaped or shallower continuation
    included."""
    span, recovery, tainted, pending = [], None, False, None
    while context.is_open() and i < len(lines):
        line = lines[i]
        if line.strip():
            info = _classify_block_line(line)
            if info["marker"] and info["indent"] == 0:
                if recovery is not None:
                    return recovery[0], span[:recovery[1]], True
                return i, span, True
            if recovery is None and info["structural"] and info["indent"] <= opened:
                recovery, pending = (i, len(span)), None
            if recovery is not None:
                if pending is not None and _is_property_line(info):
                    pass
                elif (info["value_kind"] == "scalar" and info["kind"] in ("mapping", "node",
                        "explicit value")) or (pending is not None and _is_bare_node(info, ("scalar",))):
                    tainted, pending = True, None
                else:
                    pending = _pending_owner(info)
        span.append(feed(line))
        i += 1
    if recovery is not None and (context.is_open() or tainted):
        return recovery[0], span[:recovery[1]], True
    return i, span, context.is_open()


def _block_span(lines, i, include):
    """(next index, unclosed or not) over the included block lines from i, repair26. Scalar
    bodies, same line and following line alike, open flow and quoted stretches under the one
    recovery decision, and property lines are read in structure, so a nested plain scalar
    opens no depth and no quote and a wrapped flow node is taken whole."""
    pending, unclosed = None, False
    while i < len(lines) and include(lines[i]):
        line, info = lines[i], _classify_block_line(lines[i])
        if pending is not None and _is_property_line(info):
            i += 1
            continue
        if pending is not None and _is_bare_node(info, ("scalar",)) and info["indent"] >= pending:
            owner, pending = pending, None
            i += 1
            while i < len(lines) and len(lines[i]) - len(lines[i].lstrip(" \t")) > owner:
                i += 1
            continue
        pending = None
        i += 1
        if info["value_kind"] == "scalar" and info["kind"] in ("mapping", "node", "explicit value"):
            while i < len(lines) and len(lines[i]) - len(lines[i].lstrip(" \t")) > info["owner"]:
                i += 1
            continue
        context = _open_context(line, info)
        if context is not None and context.is_open():
            def feed(text, context=context):
                context.feed("\n" + text.strip())
                return text.strip()
            i, _, still = _open_stretch(lines, i, context, info["indent"], feed)
            unclosed = unclosed or (still and not info["tight"])
            continue
        pending = _pending_owner(info)
    return i, unclosed


def _block_line(line, scalar_column=True):
    """(stripped, context or None, scalar column or None, structural) for one block line.

    Repair25, on the one shared classification in repair26. Block context is decided first,
    in structure, and only a node that is itself a flow container or a quoted scalar ever
    reaches the flow machine. A plain key runs to its real mapping indicator, a tight colon
    directly before a bracket, brace, or quote in the key included, and the block scalar
    after such a key is a block scalar whose body is excepted under the owner column every
    later reader uses. Structural answers whether the line stands as block structure of its
    own, which is what bounds a malformed open stretch."""
    info = _classify_block_line(line)
    if info["kind"] == "empty" and info["value_kind"] == "empty" and not info["structural"]:
        return "", None, None, False
    if info["kind"] == "marker":
        return line[:_comment_cut(line, info["indent"])].rstrip(), None, None, True
    if info["value_kind"] in ("flow", "quoted", "scalar"):
        stripped, context, scalar = _block_node(line, info["value_pos"])
        column = info["owner"] if scalar and scalar_column else None
        if column is not None and info["dashes"]:
            _census_depth(info["dashes"])
        return stripped, context, column, info["structural"]
    return (line[:_comment_cut(line, info["value_pos"])].rstrip(), None, None,
            info["structural"])


def _strip_stub_comments(text):
    """YAML comments removed, quoted text kept, block and flow context decided in structure.

    Repair24 put every flow reader on one flow context, and both its audits then showed the
    context lifetime around that context was not structural yet: a block line reached the
    flow machine before block context was decided, so a plain block scalar key holding an
    opening bracket or brace raised flow depth, its body was never excepted, and an unclosed
    quote in that body leaked into the real lines after it; and a line starting at flow
    depth zero got a fresh context, so a quoted scalar wrapped in block position lost its
    quote at the line break and a separated hash inside it cut the closing quote. Repair25
    decides each block line first, in _block_line above, and only a node that is itself a
    flow container or a quoted scalar carries the one flow context. That context then stands
    across every wrapped line of the stretch it opened, in block and in flow position alike,
    quote, backslash escape, doubled quote, depth, boundary, and pending indicator state
    together, however many lines the stretch takes, so a hash inside the quote is text at
    the start or the middle of a continuation and the real comment after the closing quote
    still cuts. A block scalar body is scalar text, kept whole under the same indentation
    rule the later readers use, and changes no context, whatever punctuation its plain or
    quoted key held and whatever unclosed quote, bracket, hash, or fake list the body holds.
    An apostrophe in a plain token, a quote inside a plain scalar, and a quote in a comment
    open nothing, because no plain or comment text reaches the flow machine at all.

    A stretch that closes keeps every line it took, a continuation beginning with a key
    shaped entry at the start of its line included, exactly as the census keeps it. A
    malformed stretch still open at the end of the stub is bounded at the first block
    structure at or shallower than the line that opened it, a following section, document
    marker, dash item, or mapping included: the lines before that boundary keep the open
    reading, and the boundary and everything after it are read again in block context, so
    no quote or depth leaks into a following section, and each stub starts fresh, so none
    leaks across stubs either. That is the same give back the census makes, decided here
    before any comment in the following section can be kept as structure. No audit string,
    fixture name, or spelling exception stands anywhere in it.    Repair26 puts this reader, the gate, and the census on the one shared classification and
    the one recovery decision above. A block scalar header on the line after its key or dash,
    properties before it in every order included, answers to the node that owns it, so its
    body at the header column is scalar text here and in every later reader."""
    lines, out, i, pending = text.splitlines(), [], 0, None

    def scalar_body(owner):
        nonlocal i
        while i < len(lines):
            if not lines[i].strip():
                out.append("")
                i += 1
                continue
            if len(lines[i]) - len(lines[i].lstrip(" \t")) > owner:
                out.append(lines[i].rstrip())
                i += 1
                continue
            break

    while i < len(lines):
        line = lines[i]
        if not line.strip() or line.lstrip(" \t").startswith("#"):
            out.append("")
            i += 1
            continue
        info = _classify_block_line(line)
        if pending is not None and _is_property_line(info) and info["indent"] >= pending:
            out.append(_block_line(line)[0])
            i += 1
            continue
        if pending is not None and _is_bare_node(info, ("scalar",)) and info["indent"] >= pending:
            owner, pending = pending, None
            out.append(_block_line(line)[0])
            i += 1
            scalar_body(owner)
            continue
        pending = None
        stripped, context, scalar, _ = _block_line(line)
        i += 1
        if scalar is not None:
            out.append(stripped)
            scalar_body(scalar)
            continue
        if context is None or not context.is_open():
            out.append(stripped)
            pending = _pending_owner(info)
            continue

        def feed(text, context=context):
            if not text.strip():
                context.feed_char("\n")
                return ""
            return _feed_comment_line(context, text)

        i, span, _ = _open_stretch(lines, i, context, info["indent"], feed)
        out.append(stripped)
        out.extend(span)
    return "\n".join(out)

# Repair20, the placement census scan, read quote aware and bounded in repair21, and made
# truly iterative in repair22. Census only: it reads a comment stripped stub for the entries
# in its targets and archs lists, in every section and at every nesting, and it can export
# nothing and place no block. The gate's own reading above stays the one grammar that decides
# symbols; this scan exists because the census owes every distinct placement entry seen.
# Repair29, the same scan, asked for one document, also records the placement evidence it saw,
# each entry under its own key and each targets or archs key stated in a form the parser cannot
# read, so fallback eligibility sees exactly what the census can print and what it knows was
# stated and unread, through no second grammar. A list the gate contributes nothing from, in undefineds, in reexported libraries, mixed, or
# nested, is exactly the shape evidence a parser miss needs. A list is a flow list, wrapped
# lines included, or a block sequence indented under its key or at the key column. A scalar,
# a quoted scalar spelling a list, a comment, and text inside a block scalar are no list and
# count nothing. A nested flow list gives its leaf entries; a mixed item, a mapping, a spaced
# or comma token, gives its own text as one entry, so the spelling seen is the spelling
# printed. That mixed entry text is the one cost that can grow with nesting: each mixed entry
# is sliced from the text once and printed whole, so a deeply alternating synthetic value can
# make the placement line long in proportion to the mixed spellings it states, while the scan
# itself reads each character once and never re-reads inner text for a level.
#
# Repair22, after both repair21 audits. Every census flow path, flow entries, flow placement,
# mixed entries, implicit and explicit mappings, placement lists, nonplacement values, and a
# list nested under a value that is not itself a list, goes through the one bounded state
# machine below. Its open containers stand on one explicit stack, lists and mappings together,
# and the entries are then walked from the recorded spans on an explicit stack of the same
# frames; no census function calls itself, directly or through another census function, once
# per nesting level, and the block mapping lines under a sequence item stand on an explicit
# work stack for the same reason. The one stated limit is 4096, on the existing counting
# basis: nested flow containers open at once in one flow value, lists and mappings counted
# together, or repeated dash items nested on a block line or in a block sequence, with the
# dash items that directly hold a sequence or bare flow value counted in its base as before.
# Past that limit the stub refuses by name, fail closed, with the partial census of the stubs
# read whole before it, never a recursion error and never a census quietly missing. That named
# depth refusal is the one refusal this scan can make. No recursion limit is raised and no
# recursion error is caught anywhere here.
#
# A flow key is read as a whole token first, quote aware, and accepted only when that whole
# token is exactly targets or exactly archs in a key position. A dash or a tight colon inside
# a plain token is part of that token, never a boundary, so a joined or hyphenated key is the
# other key it is and invents no placement. Repair23 gives the two flow indicators their own
# rules: a dash counts only with the separation YAML requires, while a complex key mark in a
# flow explicit key position needs no following separation and may stand tight against the
# whole key token or quoted key after it, the whole token boundary rule still governing what
# follows. A colon counts only in a real mapping indicator position. An explicit flow key
# reads in structure, spaces, tabs, and line breaks between the complex key mark, the whole
# key token, the mapping colon, and the list included. A block scalar is recognized by its
# scalar header after any node properties, an anchor, a tag, or both in either order, and its
# body counts nothing. Repair23 decides that context first: a block key is read in block
# context, a quoted key quote aware and a plain key to its real mapping indicator, so a comma,
# bracket, brace, colon, or hash in the key is key text and never hides the scalar header,
# while a value or item that is itself a flow container stays flow and is never reinterpreted
# as a block key to go looking for a scalar. Repair24: this scan, comment stripping, flow
# openness, balanced bracket reading, and flow list entry splitting all decide a quote in
# the one structural flow context, so a quoted key tight against a complex key mark holds
# its hash, bracket, brace, comma, and colon as key text for every reader. Keys read here are mapping keys at a line
# start, repeated dash items, quoted and spaced colon spellings included, and flow keys outside
# quotes, because a section the gate skips whole may spell them so; a block complex key, an
# alias standing for a list, or a list hidden in a scalar is not guessed at.
_CENSUS_DEPTH_LIMIT = 4096
# One node property: an anchor, or a tag, a verbatim tag and the bare non specific tag included.
_CENSUS_PROPERTY = r"(?:&[^\s\[\]{},]+|!(?:<[^>\s]*>|[^\s\[\]{},]*))"
_CENSUS_DASH = re.compile(r"^([ \t]*)-(?:[ \t]+(.*))?$")
_CENSUS_ANCHORS = re.compile(r"(?:" + _CENSUS_PROPERTY + r"[ \t\n]+)+")
_CENSUS_PROPERTY_AT = re.compile(_CENSUS_PROPERTY + r"(?=[ \t\n]|$)")
_CENSUS_BLOCK_SCALAR = re.compile(r"^[|>](?:[+-]?\d*|\d*[+-]?)$")


def _census_depth(depth):
    """The one census refusal, repair21: nesting past the stated limit fails closed by name.
    The stub in progress rolls back as every refused stub does, so the partial census printed
    with this refusal covers exactly the stubs read whole before it."""
    if depth > _CENSUS_DEPTH_LIMIT:
        raise SystemExit(
            f"FAIL CLOSED: an SDK stub nests census flow lists, flow mappings, or dash items "
            f"more than {_CENSUS_DEPTH_LIMIT} levels deep; refusing that stub rather than "
            "reading it without a bound or leaving its placement out of the census. The "
            "census counts cover only the stubs read whole before it."
        )


def _census_bare(value):
    """A value with any anchor or tag before it dropped, an anchor standing alone included."""
    return re.sub(r"^(?:" + _CENSUS_PROPERTY + r"(?:[ \t\n]+|$))+", "", value)


def _census_is_block_scalar(value):
    """Repair22: a block scalar header after any node properties. An anchor alone, a tag
    alone, and an anchor and a tag together in either order are properties of the scalar that
    follows, literal or folded, chomping and indentation indicators included; they never make
    scalar body into structure, and they do not hide a real list, key, or mapping either,
    because only the scalar header itself answers here."""
    return bool(_CENSUS_BLOCK_SCALAR.match(_census_bare(value.strip())))


def _census_block_scalar_column(line):
    """The owner column a same line block scalar body must stand deeper than, or None when the
    line holds no block scalar, by the one shared classification, repair26. A scalar on a
    following line is decided from its pending owner in the readers that hold the lines."""
    info = _classify_block_line(line)
    if info["dashes"]:
        _census_depth(info["dashes"])
    if info["value_kind"] == "scalar" and info["kind"] in ("mapping", "node", "explicit value"):
        return info["owner"]
    return None


def _census_evidence(evidence, kind, key, entry=None):
    """Repair29: one placement evidence record, when a caller asked the scan for evidence.
    Repair30: a blocking record stands in its own right, with no placement key owed, because
    an ambiguous flow mapping, an unclosed stretch, and dash content under a valued key are
    evidence the decision must see, never the absence of a record."""
    if evidence is not None and (key in ("targets", "archs") or kind == "blocking"):
        evidence.append((kind, key, entry))


def _readable_flow_item(text):
    """Repair30: one flow placement item the parser's own grammar reads whole.

    An empty item is the empty entry the flow list reading has always dropped. A closed quoted
    scalar standing alone is read under the quoted scalar rules, a doubled single quote and a
    double quoted escape included, and nothing may stand after its closing quote. Everything
    else owes the one plain token the block sequence grammar reads: no anchor, tag, or alias,
    whose meaning this parser does not read, no indicator opening it, no mapping colon, and no
    space, comma, or container character inside it. A spaced, explicit, dash, mapping, or
    property item is therefore unread, whatever it may name, exactly as in a block sequence."""
    t = text.strip()
    if not t:
        return True
    if t[0] in "'\"":
        # Repair31: no decoder is added. A double quoted escape is meaning this parser keeps
        # as written and therefore does not read, in a placement item exactly as in a key.
        return isinstance(_quoted_item(t), str) and not (t[0] == '"' and "\\" in t)
    return not (t[0] in "&!*[]{},#|>%@`?:-" or t.endswith(":")
                or any(c in t for c in " \t\n,[]{}"))


def _readable_key_token(raw, text, colon):
    """Repair31: one key token the grammar reads whole, asked of the token itself.

    A bare key is the bare spelling the block parser reads, standing tight against its colon
    with separation or a container close after that colon. A quoted key is one closed quoted
    scalar with no double quoted escape, because no decoder reads an escape here. Everything
    else, an alias, a merge, a spaced or tight spelling, a dotted or spaced plain token, or a
    token untainted only by accident, is a key whose meaning this grammar does not read. The
    caller adds properties, an explicit mark, and lack of boundary, so this is the one key
    judgment and never a look for a literal placement spelling first."""
    if colon + 1 < len(text) and text[colon + 1] not in " \t\n]}":
        return False
    if raw[:1] in ("'", '"'):
        return (isinstance(_quoted_item(raw), str) and bool(_quoted_item(raw))
                and not (raw[0] == '"' and "\\" in raw))
    return re.fullmatch(r"[A-Za-z_][A-Za-z0-9_-]*", raw) is not None


def _readable_flow_list(text, frame):
    """Repair29, judged whole in repair30: a flow placement list the parser closes whole.

    Its own bracket must have closed it outside any quote, as the scan recorded when that
    closer stood, so a frame still open at the text end, a bracket standing inside an unclosed
    quote, and a mismatched closer are unclosed evidence however the scan bounded the frame
    for counting. No anchor or tag may stand before it, no container may stand inside it,
    every item must be a token the grammar reads whole, and nothing but a separator or the
    closing of its container may stand after it in the item that holds it, inside a flow
    mapping exactly as standing alone. The recorded frame answers all of it, its children
    first, so no inner text is ever read again, however deep the nesting."""
    if frame.kind != "[" or not frame.closed or frame.properties:
        return False
    if any(children for _, _, children in frame.items):
        return False
    if frame.holder is not None and text[frame.end:frame.holder[1]].strip():
        return False
    return all(_readable_flow_item(text[start:stop]) for start, stop, _ in frame.items)


class _CensusFrame:
    """One flow container as the state machine recorded it: its kind, its span, its items as
    spans with the containers opened inside each, and the targets or archs key, or the caller,
    that stated it as a placement list, repair29. The root of a value is a frame of no kind."""

    __slots__ = ("kind", "opened", "end", "items", "cur", "children", "placement", "closed",
                 "holder", "keys", "properties")

    def __init__(self, kind, opened, placement=False):
        self.kind, self.opened, self.end, self.placement = kind, opened, None, placement
        self.items, self.cur, self.children = [], opened + 1, []
        # Repair30: whether its own closer closed it, the item span that holds it, the mapping
        # keys read at its own level, and whether an anchor or tag stood before it. Bounding a
        # still open frame at the text end for counting sets none of these readable.
        self.closed, self.holder, self.keys, self.properties = False, None, [], False


def _census_colon_indicator(text, j):
    """A colon in a real mapping indicator position, by the one flow context rule."""
    return _FlowContext.colon_is_indicator(text[j - 1] if j > 0 else None,
                                           text[j + 1] if j + 1 < len(text) else None)


def _census_plain(text, j):
    """(end, colon or None) for the plain scalar starting at j, read whole, repair22.

    The scalar runs to a flow character or to a colon in a real mapping indicator position.
    A dash joining word parts, a leading dash with no separation after it, a tight colon, and
    spaces inside the scalar are all part of it, so the whole token before a mapping colon is
    the key token and nothing inside it is a boundary. A quoted stretch the one flow
    context opens inside the scalar, where no boundary stands, is skipped whole, so its
    commas and brackets end nothing, and a question mark in the token opens no quote."""
    i = j
    while i < len(text):
        c = text[i]
        if c in ",[]{}":
            break
        if c == ":" and _census_colon_indicator(text, i):
            return i, i
        if c in "'\"" and i > j and _FlowContext.quote_opens(text[i - 1], False):
            i = _skip_quoted(text, i)
            continue
        i += 1
    return i, None


def _census_flow_scan(text, start, base_depth, placement=False, stop_at_root=False, evidence=None):
    """(root frame, end) for one flow value, the one census flow state machine, repair22.

    The text is read once, left to right, outside quotes. Open containers stand on one explicit
    stack, lists and mappings together, their count checked against the one limit as each
    opens, so alternating containers cost no call and no re-read per level, closed, unclosed,
    or mismatched alike: a closer closes the container open, and a container still open at the
    end ends there. A boundary is the start of the value or the place after an opener, a comma,
    a mapping colon, a dash indicator with its separation, or a complex key mark, tight or spaced. At a boundary an
    anchor or tag is a node property, and a whole plain or quoted token exactly targets or
    archs before a mapping colon states the list after it as a placement list, an explicit
    complex key and spaces, tabs, or line breaks in every gap included, because the mark, the
    token, and the colon are read in structure and separation is skipped between them.
    Repair24: boundary, mark, and quote are decided by the one structural flow context every
    flow text reader uses, this scan moving it by token as the other readers move it by
    character. Repair23: the dash and the complex key mark carry their own rules. A dash is an indicator
    only with the separation YAML requires, unchanged. A complex key mark in an explicit key
    position, inside a flow container at a boundary with no mark already read for that key,
    needs no following
    separation, so it may stand tight against the whole key token, the quoted key, or the node
    properties after it. What follows the mark is still read whole, so a joined key invents
    nothing, and a mark inside a quoted or plain token, joined to the token before it, or
    standing where no boundary stands is token text, never an indicator. Any
    other token, a joined key included, is the scalar or other key it is. A quoted scalar is
    skipped whole, escapes and doubled quotes included. A placement key whose value is no flow
    list states nothing here and the reading carries on inside its value, so a list nested
    under it is still seen."""
    root = _CensusFrame("", start - 1)
    root.cur = start
    stack, context, pending, j, end = [root], _FlowContext(), placement, start, len(text)
    # Repair29: each placement key this scan reads in flow, with the list frame it stated or
    # None, so a scalar, mapping, or empty placement value is recorded unread below, and a
    # nested or mixed list is judged from its recorded frame, no text read again.
    stated, pending_stated = [], None
    # Repair30: every container this scan opens, for the ambiguity of a flow mapping at its
    # own level, and whether an anchor or tag stands at the boundary being read, so a property
    # before a placement key or list is never read as a clean key or list.
    frames, properties = [], False

    def finish_item(frame, stop):
        for child in frame.children:
            child.holder = (frame.cur, stop)
        frame.items.append((frame.cur, stop, frame.children))
        frame.children = []

    def note_key(key, colon_end, raw_start, raw_end):
        nonlocal pending, pending_stated, properties
        # Repair31: every key token this traversal records is judged, keys as well as values,
        # so an alias, merge, escape, spaced, or tight key can never be clean by silence.
        tainted = (properties or context.explicit or not context.boundary
                   or raw_end != colon_end - 1
                   or not _readable_key_token(text[raw_start:raw_end], text, colon_end - 1))
        stack[-1].keys.append((len(stack[-1].items), key, colon_end, tainted))
        pending = key if context.boundary and key in ("targets", "archs") else False
        pending_stated = [key, None, tainted] if key in ("targets", "archs") else None
        if pending_stated is not None:
            stated.append(pending_stated)
            if not pending:
                pending_stated = None
        properties = False
    while j < len(text):
        c = text[j]
        context.prev = text[j - 1] if j > start else None
        if c in " \t\n":
            j += 1
            continue
        if c in "[{":
            frame = _CensusFrame(c, j, pending if c == "[" else False)
            frame.properties = properties
            properties = False
            if c == "[" and pending and pending_stated is not None:
                pending_stated[1] = frame
            stack[-1].children.append(frame)
            stack.append(frame)
            frames.append(frame)
            _census_depth(base_depth + len(stack) - 1)
            context.opened()
            pending, j = False, j + 1
            continue
        if c in "]}":
            if len(stack) > 1:
                frame = stack.pop()
                # Repair30: only its own closer, standing outside any quote as this scan reads
                # it, closes a container. A mismatched closer bounds it for counting only.
                frame.closed = c == ("]" if frame.kind == "[" else "}")
                finish_item(frame, j)
                frame.end = j + 1
                context.closed()
            else:
                context.token()
            pending, properties, j = False, False, j + 1
            if stop_at_root and len(stack) == 1:
                end = j
                break
            continue
        if c == ",":
            frame = stack[-1]
            finish_item(frame, j)
            frame.cur = j + 1
            context.separated()
            pending, properties, j = False, False, j + 1
            continue
        if c == ":" and _census_colon_indicator(text, j):
            # A mapping colon no key token claimed, a container key's colon included.
            context.separated()
            pending, properties, j = False, False, j + 1
            continue
        if c == "-" and context.dash_is_indicator(text[j + 1] if j + 1 < len(text) else None):
            # A sequence indicator, with the separation YAML requires. A dash tight against
            # a word is part of that word's plain token below, exactly as before.
            context.separated()
            pending, properties, j = False, False, j + 1
            continue
        if c == "?" and context.mark_is_indicator(text[j + 1] if j + 1 < len(text) else None):
            # A complex key mark in a flow explicit key position, repair23, decided in the
            # one flow context in repair24. Flow context asks no following separation of it,
            # so a tight key token, quoted key, or node property after it still reads in
            # structure, and the boundary stands for that key. One mark serves one key: a
            # second mark, tight or spaced, is token text.
            context.marked()
            pending, properties, j = False, False, j + 1
            continue
        if context.boundary and c in "&!":
            prop = _CENSUS_PROPERTY_AT.match(text, j)
            if prop:
                properties = True
                j = prop.end()  # a node property; the boundary and any placement stand
                continue
        if c in "'\"" and context.quote_starts():
            stop = _skip_quoted(text, j)
            k = stop
            while k < len(text) and text[k] in " \t\n":
                k += 1
            if k < len(text) and text[k] == ":" and _census_colon_indicator(text, k):
                note_key(_quoted_item(text[j:stop]), k + 1, j, stop)
                context.separated()
                j = k + 1
            else:
                context.token()
                pending, properties, j = False, False, stop
            continue
        stop, colon = _census_plain(text, j)
        if colon is not None:
            # The whole token first: only exactly targets or exactly archs, in a key
            # position, is a placement key. A substring match is never a key.
            token = text[j:stop].strip()
            note_key(token, colon + 1, j, stop)
            context.separated()
            j = colon + 1
        else:
            context.token()
            pending, properties, j = False, False, max(stop, j + 1)
    while stack:
        frame = stack.pop()
        if frame.end is None:
            finish_item(frame, end)
            frame.end = end
    if evidence is not None:
        for key, frame, tainted in stated:
            if tainted or frame is None or not _readable_flow_list(text, frame):
                _census_evidence(evidence, "unread", key)
        for frame in [root] + frames:
            if any(tainted for _, _, _, tainted in frame.keys):
                _census_evidence(evidence, "blocking", None)
            if frame.kind == "{":
                # Repair30: a duplicated known key at a flow mapping's own level is ambiguous
                # in the decision, exactly as in a block the parser places, and a duplicated
                # other key is the other key it is.
                known = [key for _, key, _, _ in frame.keys if key in _TBD_KEYS]
                if len(known) != len(set(known)):
                    _census_evidence(evidence, "blocking", None)
    return root, end


def _census_flow_walk(text, frame, placement, evidence=None):
    """Placement entries from one recorded frame, on an explicit stack, repair22.

    Searching a nonplacement frame visits the containers inside it, a placement list among
    them read as one. A placement list gives its items: a nested list standing alone as an
    item, an anchor or tag before it included, gives its leaves; a quoted entry is unquoted
    as the gate unquotes it; any other mixed entry keeps its own text as one entry and also
    gives any placement list stated inside it, from the spans the scan already recorded, so
    no inner text is ever read again. Repair29: a placement frame carries its own key, and
    each entry it gives is recorded under that key when evidence was asked for, so targets
    and archs are never read for each other."""
    entries, stack = [], [("placement" if placement else "search", frame, placement)]
    while stack:
        what, node, key = stack.pop()
        if what == "search":
            tasks = [("placement" if child.placement else "search", child, child.placement)
                     for _, _, children in node.items for child in children]
            stack.extend(reversed(tasks))
            continue
        if what == "placement":
            stack.extend(("item", item, key) for item in reversed(node.items))
            continue
        s, e, children = node
        while s < e and text[s] in " \t\n":
            s += 1
        while e > s and text[e - 1] in " \t\n":
            e -= 1
        anchored = _CENSUS_ANCHORS.match(text, s, e)
        if anchored and anchored.end() < e:
            s = anchored.end()
        if s >= e:
            continue
        if len(children) == 1 and children[0].kind == "[" \
                and children[0].opened == s and children[0].end == e:
            stack.append(("placement", children[0], key))
            continue
        t = text[s:e]
        if t[0] in "'\"":
            value = _quoted_item(t)
            if isinstance(value, str):
                entries.append(value or t)
                _census_evidence(evidence, "entry", key, value or t)
                continue
        entries.append(t)
        _census_evidence(evidence, "entry", key, t)
        tasks = [("placement" if child.placement else "search", child, child.placement)
                 for child in children]
        stack.extend(reversed(tasks))
    return [e for e in entries if e]


def _census_flow_entries_at(text, start, base_depth=0, evidence=None, key=True):
    """(entries, end) for one placement flow list, nested lists flattened to their leaves,
    through the one state machine above. Repair29: when evidence was asked for under a named
    key, a list the block parser cannot read whole, nested, mixed, unclosed, or holding text
    after its closing bracket, is recorded unread for that key."""
    root, end = _census_flow_scan(text, start, base_depth, placement=key, stop_at_root=True,
                                  evidence=evidence)
    children = [child for _, _, found in root.items for child in found]
    if evidence is not None and key in ("targets", "archs") and (
            not children or not _readable_flow_list(text, children[0])
            or text[end:].strip()):
        _census_evidence(evidence, "unread", key)
    return (_census_flow_walk(text, children[0], key, evidence) if children else []), end


def _census_flow_entries(text):
    return _census_flow_entries_at(text, 0)[0] if text.startswith("[") else []


def _census_flow_placement(text, base_depth=0, evidence=None):
    """Every targets and archs flow list entry in one flow value, census only, through the
    one state machine above. The scan can export nothing and place no block."""
    root, _ = _census_flow_scan(text, 0, base_depth, evidence=evidence)
    return _census_flow_walk(text, root, False, evidence)


def _census_item_entries(item, depth=1, evidence=None, key=None):
    t = item.strip()
    while True:
        nested = re.match(r"^-(?:[ \t]+(.*))?\Z", t, re.S)
        if not nested:
            break
        depth += 1
        _census_depth(depth)
        t = (nested.group(1) or "").strip()
    if not t:
        return []
    # Repair26: the shared classification decides the item, on its first line, so plain item
    # text and a plain key holding placement words reach no flow reader. Only a flow node, or
    # the flow value of a mapping item, is read for placement stated inside it, beside the
    # mixed item text the census has always printed.
    info = _classify_block_line(t.splitlines()[0])
    bare = _census_bare(t)
    if info["kind"] == "node" and info["value_kind"] == "flow" and bare.startswith("["):
        got, end = _census_flow_entries_at(bare, 0, depth, evidence, key or True)
        return got + _census_flow_placement(bare[end:], depth, evidence)
    if info["kind"] == "node" and info["value_kind"] == "quoted":
        value = _quoted_item(bare)
        got = value or t if isinstance(value, str) else t
        _census_evidence(evidence, "entry", key, got)
        return [got]
    if info["kind"] == "mapping" and info["value_kind"] == "flow":
        if info["properties"] or info["value_properties"] or info["tight"]:
            _census_evidence(evidence, "unread", info["key"])
        value = t[info["node_pos"]:]
        _census_evidence(evidence, "entry", key, t)
        if info["key"] in ("targets", "archs") and value.startswith("["):
            got, end = _census_flow_entries_at(value, 0, depth, evidence, info["key"])
            return [t] + got + _census_flow_placement(value[end:], depth, evidence)
        if info["key"] in ("targets", "archs"):
            _census_evidence(evidence, "unread", info["key"])
        return [t] + _census_flow_placement(value, depth, evidence)
    if info["kind"] == "node" and info["value_kind"] == "flow":
        _census_evidence(evidence, "entry", key, t)
        return [t] + _census_flow_placement(bare, depth, evidence)
    if info["kind"] == "mapping" and info["key"] in ("targets", "archs"):
        _census_evidence(evidence, "unread", info["key"])
    _census_evidence(evidence, "entry", key, t)
    return [t]


def _census_sequence_entries(raw, evidence=None, key=None):
    """(entries, rest) for a placement block sequence, nested dash items included. A deeper
    non dash line joins the item before it only while that item's flow or quoted value is
    still open, so a wrapped nested list reads whole. The other non dash lines are the block
    mapping lines under an item, handed back for the caller's explicit work stack, repair22,
    never a call per nesting level. Repair26: every line is read by the one shared
    classification and the one recovery decision, so plain item text opens nothing, and a
    block scalar body is excepted from both, same line or following line, anchored or tagged
    or plain, in an item or under a mapping key, a dash shaped or key shaped body line
    included, and the real entry after it still reads."""
    items, rest, i, pending = [], [], 0, None
    while i < len(raw):
        line, info = raw[i], _classify_block_line(raw[i])
        if pending is not None and _is_property_line(info):
            i += 1
            continue
        if pending is not None and _is_bare_node(info, ("scalar",)) and info["indent"] >= pending:
            owner, pending = pending, None
            if items and not items[-1]:
                items[-1] = line.strip()
            i += 1
            while i < len(raw) and len(raw[i]) - len(raw[i].lstrip(" \t")) > owner:
                i += 1
            continue
        pending = None
        dash = _CENSUS_DASH.match(line)
        i += 1
        if dash:
            items.append((dash.group(2) or "").strip())
            sink = items
        else:
            rest.append(line)
            sink = rest
        if info["value_kind"] == "scalar" and info["kind"] in ("mapping", "node",
                                                                "explicit value"):
            while i < len(raw) and len(raw[i]) - len(raw[i].lstrip(" \t")) > info["owner"]:
                i += 1
            continue
        context = _open_context(line, info)
        if context is not None and context.is_open():
            def feed(text, context=context):
                context.feed("\n" + text.strip())
                return text.strip()

            start = i
            i, span, _ = _open_stretch(raw, i, context, info["indent"], feed)
            if sink is items:
                items[-1] += "".join("\n" + part for part in span)
            else:
                rest.extend(raw[start:i])
            continue
        pending = _pending_owner(info)
    if evidence is not None and key in ("targets", "archs"):
        # Repair29: the block parser's own sequence grammar judges the whole sequence, so a
        # nested, mixed, empty item, mapping, or tabbed sequence is unread for its key, and
        # a clean sequence of plain or quoted tokens is read, exactly as in a block.
        got = _block_sequence_entries(raw)
        if got is None or got[1] or any(item[:1] == '"' and "\\" in item for item in items):
            _census_evidence(evidence, "unread", key)
    entries = []
    for item in items:
        entries.extend(_census_item_entries(item, evidence=evidence, key=key))
    return entries, rest


def _placement_entries(text, evidence=None):
    """(file level, block) placement entries of one comment stripped stub, census only.

    File level is a targets or archs key at the start of its line with no dash; every other
    placement list, any section, any nesting, a flow list or mapping included, is a block
    entry. Repair26: every line is read by the one shared block and flow classification and
    the one recovery decision comment stripping and the gate use, so a flow node under any
    valid simple block key is reached, dotted, comma, quoted, digit first, spaced, bracketed,
    slash, and hash keys included, plain text opens nothing, a block scalar same line or on
    the line after its key or dash excepts its body under its owner, and a malformed stretch
    gives back the first structure at or shallower than its opening line in this reader too,
    a same column mapping or dash item included. A flow or quoted value consumes its wrapped
    lines while it is open, a continuation beginning with a key shaped entry included. A plain
    or quoted scalar consumes its deeper lines, so list text inside either counts nothing. An
    empty value holding no placement sequence or following node is left line by line, so the
    blocks under a section key are seen. Repair22: the block mapping lines under a sequence
    item are a frame on one explicit work stack, their entries going to the sequence's own
    sink as before, so alternating block sequences and mappings cost no call per level. A
    block complex key stays unguessed: its scalar body is excepted and its open stretch is
    taken whole, and nothing in it is counted. Repair29: when evidence is given, this same
    traversal records each placement entry under its own key and each targets or archs key
    it reads in a form the parser cannot read, scalar, block scalar, quoted scalar, mapping,
    nested, mixed, empty, or an explicit placement key included, and nothing else changes:
    a comment was stripped before this, and prose, another key's scalar body, and a symbol
    name state no placement key here and record nothing."""
    file_entries, block_entries = [], []
    whole = [line for line in text.splitlines() if line.strip()]
    if evidence is not None and not _accounted_document(whole):
        # Repair31: the whole accounting stands in this same evidence, beside every entry the
        # census prints below. A line or node no account consumed is a blocking record, never
        # the absence of one, and the census listing itself is never weakened to hide it.
        _census_evidence(evidence, "blocking", None)
    work = [[whole, 0, None]]

    def indent_of(line):
        return len(line) - len(line.lstrip(" \t"))

    def consume_open(frame, value, opened, keep=True):
        context, parts = _FlowContext(), [value] if keep else []
        context.feed(value)
        if context.is_open():
            def feed(text):
                context.feed("\n" + text.strip())
                return text.strip()

            frame[1], span, unclosed = _open_stretch(frame[0], frame[1], context, opened, feed)
            # Repair32: a stretch that never closes is blocked by the one document
            # accounting above, in this same evidence. The census recovery decision only
            # gives the following structure back for the listing; it adds no judgment.
            if keep:
                parts.extend(span)
        return "\n".join(parts)

    def skip_deeper(frame, col):
        while frame[1] < len(frame[0]) and indent_of(frame[0][frame[1]]) > col:
            frame[1] += 1

    def read_flow(frame, value, key, sink, opened, depth=0):
        whole = consume_open(frame, value, opened)
        bare = _census_bare(whole)
        if bare != whole:
            # Repair30: an anchor or tag before a placement list is a value the block parser
            # refuses, so the list under it is stated and unread, however clean it looks bare.
            _census_evidence(evidence, "unread", key)
        other = frame[2] if frame[2] is not None else block_entries
        if key in ("targets", "archs") and bare.startswith("["):
            got, end = _census_flow_entries_at(bare, 0, depth, evidence, key)
            sink.extend(got)
            other.extend(_census_flow_placement(bare[end:], depth, evidence))
        else:
            if key in ("targets", "archs"):
                _census_evidence(evidence, "unread", key)
            other.extend(_census_flow_placement(bare, depth, evidence))

    while work:
        frame = work[-1]
        lines = frame[0]
        if frame[1] >= len(lines):
            work.pop()
            continue
        line = lines[frame[1]]
        info = _classify_block_line(line)
        if info["marker"] and info["kind"] == "marker":
            frame[1] += 1
            continue
        frame[1] += 1
        if info["dashes"]:
            _census_depth(info["dashes"])
        if info["value_kind"] == "scalar" and info["kind"] in ("mapping", "node",
                                                                "explicit value"):
            if info["kind"] == "mapping":
                _census_evidence(evidence, "unread", info["key"])
            skip_deeper(frame, info["owner"])
            continue
        if info["explicit"] or info["kind"] == "explicit value":
            # Repair29: a complex key stays unguessed for the census, and an explicit
            # placement key is exactly a placement stated and unread.
            stated = info["key"] if info["kind"] == "mapping" else line[info["content_pos"]:].strip()
            if stated[:1] in ("'", '"') and isinstance(_quoted_item(stated), str):
                stated = _quoted_item(stated)
            _census_evidence(evidence, "unread", stated)
            if info["value_kind"] in ("flow", "quoted"):
                consume_open(frame, line[info["node_pos"]:].strip(), info["indent"], keep=False)
            continue
        if info["kind"] != "mapping":
            if info["value_kind"] in ("empty", "properties") and info["dashes"]:
                following = _following_node(lines, frame[1], info["owner"])
                if following is not None:
                    at, node, _ = following
                    frame[1] = at + 1
                    if node["value_kind"] == "scalar":
                        skip_deeper(frame, info["owner"])
                    elif node["value_kind"] == "flow":
                        sink = frame[2] if frame[2] is not None else block_entries
                        sink.extend(_census_flow_placement(_census_bare(consume_open(
                            frame, lines[at].strip(), node["indent"])), info["dashes"], evidence))
                    else:
                        consume_open(frame, lines[at].strip(), node["indent"], keep=False)
                continue
            if info["value_kind"] == "flow":
                sink = frame[2] if frame[2] is not None else block_entries
                sink.extend(_census_flow_placement(_census_bare(consume_open(
                    frame, line[info["content_pos"]:].strip(), info["indent"])), info["dashes"],
                    evidence))
            elif info["value_kind"] == "quoted":
                consume_open(frame, line[info["content_pos"]:].strip(), info["indent"],
                             keep=False)
            continue
        key, col = info["key"], info["owner"]
        sink = frame[2] if frame[2] is not None else (
            file_entries if not info["indent"] and not info["dashes"] else block_entries)
        value = line[info["value_pos"]:].strip()
        if (info["properties"] or info["value_properties"] or info["tight"]
                or line[info["key_pos"]:info["colon"]] != key):
            # Repair30: a placement key in a spelling the block parser does not read, quoted,
            # spaced, tight, or carrying an anchor or tag on the key or its value, is stated
            # and unread. The census still prints what it saw under it.
            _census_evidence(evidence, "unread", key)
        if info["value_kind"] == "flow":
            read_flow(frame, value, key, sink, info["indent"])
            continue
        if info["value_kind"] in ("quoted", "plain"):
            _census_evidence(evidence, "unread", key)
            if info["value_kind"] == "quoted":
                consume_open(frame, value, info["indent"], keep=False)
            skip_deeper(frame, col)
            continue
        following = _following_node(lines, frame[1], col)
        if following is not None:
            at, node, props = following
            frame[1] = at + 1
            if props:
                _census_evidence(evidence, "unread", key)
            if node["value_kind"] == "scalar":
                _census_evidence(evidence, "unread", key)
                skip_deeper(frame, col)
            elif node["value_kind"] == "flow":
                read_flow(frame, lines[at].strip(), key, sink, node["indent"])
            else:
                _census_evidence(evidence, "unread", key)
                consume_open(frame, lines[at].strip(), node["indent"], keep=False)
                skip_deeper(frame, col)
            continue
        if key not in ("targets", "archs"):
            continue
        if frame[1] >= len(lines):
            _census_evidence(evidence, "unread", key)
            continue
        dash = _CENSUS_DASH.match(lines[frame[1]])
        if not dash or len(dash.group(1)) < col:
            # Repair29: an empty placement value, or a nested mapping under it, is stated
            # and unread; the lines under it are still left line by line for the census.
            _census_evidence(evidence, "unread", key)
            continue
        seq_col = len(dash.group(1))

        def ordinary(text, seq_col=seq_col):
            return indent_of(text) > seq_col or (
                indent_of(text) == seq_col and bool(_CENSUS_DASH.match(text)))

        start = frame[1]
        frame[1], _ = _block_span(lines, frame[1], ordinary)
        got, rest = _census_sequence_entries(lines[start:frame[1]], evidence, key)
        sink.extend(got)
        if rest:
            work.append([rest, 0, sink])
    return file_entries, block_entries

def _readable_scalar(text):
    """Repair31, read whole in repair32: one plain or quoted scalar the grammar reads whole.

    A quoted scalar must close with nothing after it, its escapes non evidence outside a key
    or placement item, and no structural meaning is read from its body. A plain scalar is
    judged over the whole of its text, not only its opening. An alias, anchor, tag, block
    scalar header standing as a value, explicit, dash, or mapping indicator opening it, and a
    merge token are meaning this parser does not read, in a value, an item, and a root alike,
    and no mapping indicator may stand later in it either. The indicator is the one the shared
    classification already reads, _FlowContext.colon_is_indicator and its tight flow or quote
    spelling: a colon with separation
    after it, a colon at the text end after comment stripping, a colon before a separator or a
    container or quote opener or close, or a colon with separation before it. That one definition
    governs a plain valued key, body, sequence or flow item or value, and continuation alike,
    whatever the indicator names, after one plain word or many, inside brackets in the plain
    text, or at the end, and never by a look for a placement spelling first. A tight colon,
    followed immediately by an ordinary scalar character with no separation before it, is not
    an indicator: a URL, a time or ratio spelling, a tight colon word, and brackets holding
    no mapping indicator inside ordinary plain prose stay scalar text."""
    t = text.strip()
    if not t:
        return True
    if t[0] in "'\"":
        return isinstance(_quoted_item(t), str)
    if (t[0] in "*&!|>%@`[]{},#" or t == "<<"
            or re.match(r"^[-?:](?:[ \t\n]|$)", t)):
        return False
    return not any(c == ":" and (_FlowContext.colon_is_indicator(
        t[at - 1] if at else None, t[at + 1] if at + 1 < len(t) else None)
        or t[at + 1:at + 2] in ("'", '"'))
        for at, c in enumerate(t))

def _clean_flow_value(text, kind=None):
    """Repair31: one flow value judged at its root, and nothing else.

    The one census flow state machine reads it once, evidence asked for, so a placement list
    in it is judged by the same readable judgment, every key token by the one key judgment,
    and a duplicated known key at any mapping level is the same blocking record. Its own
    closer must have closed the root with nothing before or after it, every container inside
    it must have closed by its own closer with no anchor or tag before it and no text after
    it in its item, every mapping item must state exactly one readable key with one container
    or one scalar after it, a list item must be one container or one scalar, and an alias,
    anchor, tag, explicit, merge, escape bearing key, unclosed quote, stray item, or second
    container or key in an item is not clean. Trailing junk after a flow root therefore
    blocks exactly as trailing junk after a placement list does, and an alias item in a flow
    section exactly as an alias placement item does. The recorded frames are walked on an
    explicit stack, children first in the scan, so depth costs no call and no inner text is
    read again per level."""
    local = []
    root, end = _census_flow_scan(text, 0, 0, stop_at_root=True, evidence=local)
    children = [child for _, _, found in root.items for child in found]
    if (len(children) != 1 or (kind is not None and children[0].kind != kind)
            or text[:children[0].opened].strip() or text[end:].strip()
            or root.keys or any(record[0] != "entry" for record in local)):
        return False
    stack = children
    while stack:
        frame = stack.pop()
        if not frame.closed or frame.properties:
            return False
        keys = {}
        for item, key, colon, tainted in frame.keys:
            keys.setdefault(item, []).append((key, colon, tainted))
        for at, (start, stop, found) in enumerate(frame.items):
            if not text[start:stop].strip():
                if keys.get(at) or found:
                    return False
                continue
            if len(found) > 1 or (found and text[found[0].end:stop].strip()):
                return False
            mine = keys.get(at, [])
            if frame.kind == "{":
                if len(mine) != 1 or mine[0][2]:
                    return False
                value = mine[0][1]
            elif mine:
                return False
            else:
                value = start
            if found:
                if text[value:found[0].opened].strip():
                    return False
            elif not _readable_scalar(text[value:stop]):
                return False
            stack.extend(found)
    return True


def _clean_flow_mapping(text):
    """Repair30, keys judged in repair31: one flow mapping the scan reads whole. This is the
    flow value judgment above with a mapping owed at the root, so its words are true of keys
    as well as values: an alias, merge, escape bearing, spaced, tight, anchored, tagged, or
    explicit key is not clean, whatever it names."""
    return _clean_flow_value(text, "{")


def _accounted_document(lines):
    """Repair31, sole in repair32: every line and node of one fallback candidate, accounted once.

    The one shared classification, recovery decision, and flow state machine read the lines;
    no second grammar stands here. Each line lands in exactly one account: readable evidence,
    non placement content read whole, or blocking evidence, and this answers False for the
    blocking account. A section body is judged in the one form it takes whether or not a dash
    ever arrives, a clean scalar or plain prose body, a clean flow root, a dash sequence, or a
    block mapping read whole, and mixed forms, an alias or merge body, a duplicated known key
    in any mapping, a stray line, and any line no account consumed block on their own lines.
    Tab indentation is blocking, never invisible and never a widened grammar, exports keeping
    the plain refusal the existing grammar already makes. Block mapping keys are the bare keys
    the block parser reads; clean quoted keys with no escape stay readable in flow, where the
    one key judgment reads them. An unknown key subtree is traversed on the same explicit
    stack as a section, however deep, never skipped with its deeper lines, and ambiguity is
    one judgment over every block and flow mapping on the existing known key set, a duplicated
    unknown key stopping nothing. Repair32: no other section collector speaks beside this
    accounting. A block sequence under an accounted key is that key's value here at every
    nesting, a key column sequence included, never dash blocks after stray content, and the
    stray, mixed, duplicated, alias, merge, tab, unread, and unplaceable forms a collector
    once caught by later dash state block here on their own lines. The census placement
    evidence stands beside this account for entries and unread placement, and exports and
    reexports keep their existing plain refusal grammar; no content before a dash, first dash
    column, or later dash state anywhere decides eligibility.

    A valued key accounts for its continuations. The prose and structure line is drawn in the
    shared classification: a block scalar body, a quoted scalar body up to its own close, and
    plain multiline prose whose valued line and deeper lines hold no mapping indicator under
    the one plain scalar judgment and whose deeper lines are bare plain lines stating no dash,
    mapping, flow, quoted, explicit, alias, or merge node are scalar text read whole, fake placement
    and dash text inside a block or quoted body included. Any deeper line the classification
    reads as structure, and any deeper line at all after a closed flow, quoted, or block
    scalar value, is structure a closed key may not swallow. An alias or a node property
    standing as a value is unread even with no deeper lines, a block scalar header's own
    properties aside, because that body is scalar text either way. An empty unknown key is
    non placement content; an empty dash item, a bare flow list item, a nested dash, and an
    explicit key fit no account and block, named here."""
    entries, i = [], 0

    def indent_of(line):
        return len(line) - len(line.lstrip(" \t"))

    def consume(kind, text, owner, opened):
        # (empty, plain, or closed, flow kind or None), or None for blocking. The line index
        # is the caller's, advanced here over exactly the lines this node owns.
        nonlocal i
        if kind == "scalar":
            while i < len(lines) and indent_of(lines[i]) > owner:
                i += 1
            return "closed", None
        if kind in ("flow", "quoted"):
            context, parts, start = _FlowContext(), [text], i
            context.feed(text)
            if context.is_open():
                def feed(more):
                    context.feed("\n" + more.strip())
                    return more.strip()
                i, span, unclosed = _open_stretch(lines, i, context, opened, feed)
                if unclosed or (kind == "flow" and any(
                        "\t" in more[:indent_of(more)] for more in lines[start:i])):
                    return None
                parts.extend(span)
            whole = "\n".join(parts).strip()
            if kind == "flow":
                return ("closed", whole[:1]) if _clean_flow_value(whole) else None
            return ("closed", None) if isinstance(_quoted_item(whole), str) else None
        if kind == "plain":
            return ("plain", None) if _readable_scalar(text) and text.strip() else None
        return None

    def valued(info, text, owner, opened):
        nonlocal i
        if info["value_properties"] and info["value_kind"] != "scalar":
            return None
        if info["value_kind"] != "empty":
            return consume(info["value_kind"], text, owner, opened)
        following = _following_node(lines, i, owner)
        if following is None:
            return "empty", None
        at, node, props = following
        if node["value_kind"] != "scalar" and node["indent"] <= owner:
            return "empty", None
        if "\t" in lines[at][:indent_of(lines[at])] or (props and node["value_kind"] != "scalar"):
            return None
        i = at + 1
        return consume(node["value_kind"], lines[at].strip(), owner, node["indent"])

    while i < len(lines):
        line, info = lines[i], _classify_block_line(lines[i])
        i += 1
        if info["marker"] and info["kind"] == "marker":
            continue
        if ("\t" in line[:indent_of(line)] or info["explicit"] or info["dashes"] > 1
                or info["properties"] or info["kind"] == "explicit value"):
            return False
        if info["kind"] == "mapping":
            raw = line[info["key_pos"]:info["colon"]]
            if (re.fullmatch(r"[A-Za-z_][A-Za-z0-9_-]*", raw) is None or info["tight"]
                    or (info["colon"] + 1 < len(line) and line[info["colon"] + 1] not in " \t")):
                return False
            got = valued(info, line[info["value_pos"]:].strip(), info["owner"], info["indent"])
            if got is None:
                return False
            entries.append(("mapping", info["owner"], info["last_dash"], info["key"], got[0]))
        elif info["dashes"]:
            if info["kind"] not in ("node", "empty"):
                return False
            got = valued(info, line[info["content_pos"]:].strip(), info["last_dash"],
                         info["indent"])
            if got is None or got[1] == "[":
                return False
            entries.append(("dash", info["last_dash"], info["last_dash"], None, got[0]))
        elif info["kind"] == "node" and info["value_kind"] == "plain":
            if info["value_properties"] or not _readable_scalar(line[info["content_pos"]:]):
                return False
            entries.append(("bare", info["indent"], None, None, "plain"))
        else:
            return False

    stack, pending, at = [["map", 0, set()]], None, 0
    while at < len(entries):
        kind, col, dash, key, state = entries[at]
        start = dash if dash is not None else col
        if pending is not None:
            whose, owner = pending
            if whose == "key" and dash is not None and dash >= owner:
                stack.append(["seq", dash, set()])
            elif kind == "mapping" and dash is None and col > owner:
                stack.append(["map", col, set()])
            elif kind == "bare" and col > owner:
                stack.append(["prose", owner, set()])
            elif whose == "dash":
                return False
            pending = None
            continue
        if not stack:
            return False
        frame = stack[-1]
        if frame[0] in ("prose", "closed"):
            if start > frame[1]:
                if frame[0] == "closed" or kind != "bare":
                    return False
                at += 1
            else:
                stack.pop()
            continue
        if frame[0] == "seq":
            if dash is not None and dash == frame[1]:
                at += 1
                if kind == "mapping":
                    stack.append(["map", col, set()])
                    at -= 1
                    entries[at] = (kind, col, None, key, state)
                elif state == "empty":
                    pending = ("dash", dash)
                else:
                    stack.append(["prose" if state == "plain" else state, dash, set()])
            elif start <= frame[1] and dash != frame[1]:
                stack.pop()
            else:
                return False
            continue
        if kind == "mapping" and dash is None and col == frame[1]:
            if key in _TBD_KEYS and key in frame[2]:
                return False
            frame[2].add(key)
            at += 1
            if state == "empty":
                pending = ("key", col)
            else:
                stack.append(["prose" if state == "plain" else state, col, set()])
        elif start < frame[1]:
            stack.pop()
        else:
            return False
    return pending is None or pending[0] == "key"


def _census_name(text, limit=120):
    """A key, entry, tag, or stub path as the census prints it: as written when it is plain
    text, else quoted and cut, so no stub content can shape a report line."""
    text = str(text)
    if (limit is None or len(text) <= limit) and re.fullmatch(r"[A-Za-z0-9_.$@+<>/!-]+", text):
        return text
    return repr(text if limit is None else text[:limit])


class _StubCensus:
    """Repair19. What the SDK stub read saw, counted, for the report before any verdict.

    Counts, key names, placement entries, and stub paths only: never a symbol list, never a stub
    body. Repair20: the placement listings are whole, every distinct entry with its count, no
    cap and no cut entry, because that listing is the diagnostic payload; every other listing
    stays bounded at LIMIT. A stub in progress is pending: its counts commit only when it is
    read whole, and a refusal rolls them back, so a partial census covers exactly the stubs
    read whole before the stop. Filling it never changes what is read or placed, and refuses
    only census nesting past the stated limit, by name, repair21."""

    LIMIT = 40
    YIELDS = 5
    # The census's own placeholder words where a stub stated nothing. No stub value can spell
    # one: a tag starts with !, and a version is digits.
    OWN_WORDS = frozenset(("none stated", "no tag", "no document header"))

    def __init__(self, sdk):
        self.sdk = sdk
        self.current = None
        self.stubs = 0
        self.documents = 0
        self.loaded = 0
        self.versions = collections.Counter()
        self.tags = collections.Counter()
        self.top_keys = collections.Counter()
        self.file_place = collections.Counter()
        self.block_place = collections.Counter()
        self.sections = {}
        self.unplaced = collections.Counter()
        self.unplaced_file_placed = 0
        self.fallback_blocks = 0
        self.known_keys = collections.Counter()
        self.other_keys = collections.Counter()
        self.forms = collections.Counter()
        self.yields = []
        self.sentinel_stubs = []
        self._pending = None

    _COUNTED = ("stubs", "documents", "loaded", "versions", "tags", "top_keys", "file_place",
                "block_place", "sections", "unplaced", "unplaced_file_placed", "fallback_blocks", "known_keys",
                "other_keys", "forms", "yields", "sentinel_stubs")

    def _rel(self, path):
        try:
            return os.path.relpath(path, self.sdk)
        except ValueError:
            return path

    def begin(self, path):
        self.current = path
        self._pending = {name: copy.deepcopy(getattr(self, name)) for name in self._COUNTED}

    def discard_current(self):
        """Repair20: a refused or stopped stub counts for nothing. Its name stays, for the
        partial census line; every count returns to the stubs read whole before it."""
        if self._pending is not None:
            for name, value in self._pending.items():
                setattr(self, name, value)
            self._pending = None

    def placement(self, text):
        file_entries, block_entries = _placement_entries(text)
        self.file_place.update(file_entries)
        self.block_place.update(block_entries)

    def file_level(self, doc_place, doc, file_list):
        key, parts, _ = file_list
        parsed = _flow_list_entries("\n".join(parts).strip())
        if parsed is None or parsed[1]:
            return
        for e in parsed[0]:
            # The accepted entry evidence for an unplaced block's reason only; the printed
            # placement counts come from the whole stub scan in placement(), repair20.
            doc_place.setdefault(doc, []).append((key, e))

    def block(self, section, lists, info, placed, file_entries, fallback=False):
        counts = self.sections.setdefault(section, [0, 0])
        counts[0] += 1
        for key, form in info.get("forms", ()):
            self.known_keys[key] += 1
            self.forms[form] += 1
        for key in info.get("other_keys", ()):
            self.other_keys[key] += 1
        if placed:
            counts[1] += 1
            if fallback:
                self.fallback_blocks += 1
            return
        if info.get("ambiguous"):
            reason = "a known key stated twice made it ambiguous"
        elif placed is None and info.get("placement_keys"):
            reason = "its targets or archs value is not a list this parser reads"
        elif placed is None:
            reason = "it states no targets or archs of its own"
            if any(_entry_places(k, e) for k, e in file_entries):
                self.unplaced_file_placed += 1
        else:
            keys = {k for k, _ in lists if k in ("targets", "archs")}
            if keys == {"targets", "archs"}:
                reason = "it states targets and archs and one holds no accepted entry"
            elif "targets" in keys:
                reason = "its targets hold no accepted entry"
            else:
                reason = "its archs hold no arm64"
        self.unplaced[reason] += 1

    def end(self, path, doc_seen, doc_version, doc_tag, yielded, blocks, placed, loaded):
        self.stubs += 1
        self.documents += len(doc_seen)
        for d in doc_seen:
            self.versions[doc_version.get(d, "none stated")] += 1
            self.tags[doc_tag.get(d, "no document header")] += 1
        rel = self._rel(path)
        self.yields.append((yielded, rel))
        base = os.path.basename(path)
        for group, names in SENTINEL_STUBS:
            if base in names and len(self.sentinel_stubs) < 12:
                self.sentinel_stubs.append((group, rel, yielded, blocks, placed))
        self.loaded = loaded
        self.current = None
        self._pending = None

    def _listing(self, counter, own=False, every=False):
        # own: the census's own reason and form words, printed as written. Everything else came
        # from a stub and goes through _census_name. every, repair20: a placement listing, all
        # distinct entries with counts, none capped away and none cut, however many there are;
        # its bound is the distinct placement spellings the SDK itself states.
        items = sorted(counter.items(), key=lambda kv: (-kv[1], str(kv[0])))
        if every:
            return ", ".join(f"{_census_name(k, None)} x{n}" for k, n in items) or "none"
        name = (lambda k: k) if own else (lambda k: k if k in self.OWN_WORDS else _census_name(k))
        shown = ", ".join(f"{name(k)} x{n}" for k, n in items[:self.LIMIT])
        more = len(items) - self.LIMIT
        return (shown or "none") + (f", and {more} more distinct" if more > 0 else "")

    def report(self, toks=None):
        """The census lines. With toks, the whole read; without, the read stopped at a refusal."""
        out = []
        if toks is None and self.current is not None:
            out.append(
                "SDK stub census, partial: the stub read stopped at "
                f"{_census_name(self._rel(self.current), 200)}, see below; the counts cover "
                f"the {self.stubs} stubs read whole before it."
            )
        elif toks is None:
            out.append(
                "SDK stub census, partial: the stub read stopped after the last stub read whole, "
                f"see below; the counts cover the {self.stubs} stubs read whole."
            )
        else:
            out.append("SDK stub census, read before any verdict (counts, key names, placement "
                       "entries, and stub paths only, no stub body):")
        out.append(f"  stubs read whole: {self.stubs}; documents read: {self.documents}")
        out.append(f"  tbd-version per document: {self._listing(self.versions)}")
        out.append(f"  document tags: {self._listing(self.tags)}")
        out.append(f"  top level keys, per document: {self._listing(self.top_keys)}")
        out.append("  file level placement entries, every distinct targets and archs entry: "
                   f"{self._listing(self.file_place, every=True)}")
        out.append("  block placement entries, every distinct targets and archs entry in every "
                   "section, undefineds and reexported libraries, mixed and nested lists "
                   f"included: {self._listing(self.block_place, every=True)}")
        out.append("  a block is placed only by its own targets entry arm64-ios exactly or arm64-ios "
                   "with a numeric version only, or its own archs entry arm64 exactly; repair28 "
                   "as repair32 accounts it whole in one judgment, in a tbd-version 4 document whose file level "
                   "targets hold arm64e-ios exactly and that states no accepted arm64 entry anywhere "
                   "gate visible, no ambiguous block or mapping, no unread targets or archs key, "
                   "and no line or node unaccounted or blocking, a plain scalar holding a mapping indicator included, a block whose "
                   "only placement key is targets holding "
                   "arm64e-ios exactly is placed too, arm64e.x1-ios never places alone; "
                   f"fallback blocks placed: {self.fallback_blocks}")
        if self.sections:
            out.append("  blocks: " + "; ".join(
                f"{_census_name(name)} {read} read, {placed} placed, {read - placed} unplaced"
                for name, (read, placed) in sorted(self.sections.items())))
        else:
            out.append("  blocks: none in any exports or reexports section")
        out.append(f"  unplaced blocks by the reason they contributed nothing: {self._listing(self.unplaced, own=True)}")
        out.append("  unplaced blocks stating no placement of their own in a document whose file level "
                   f"placement holds an accepted entry: {self.unplaced_file_placed} (file level "
                   "placement is never inherited, as in tapi)")
        out.append(f"  known keys in blocks: {self._listing(self.known_keys)}")
        out.append(f"  other keys in blocks: {self._listing(self.other_keys)}")
        out.append(f"  list forms of known keys: {self._listing(self.forms, own=True)}")
        loaded = len(toks) if toks is not None else self.loaded
        out.append(f"  exported symbols loaded{'' if toks is not None else ' before the stop'}: {loaded}")
        zero = sum(1 for n, _ in self.yields if n == 0)
        out.append(f"  stubs yielding no symbols: {zero} of {self.stubs}")
        ranked = sorted(self.yields, key=lambda y: (y[0], y[1]))
        low = ranked[:self.YIELDS]
        high = sorted(self.yields, key=lambda y: (-y[0], y[1]))[:self.YIELDS]
        fmt = lambda ys: "; ".join(f"{n} {_census_name(rel, 200)}" for n, rel in ys) or "none"
        out.append(f"  lowest per stub yields: {fmt(low)}")
        out.append(f"  highest per stub yields: {fmt(high)}")
        found = {g for g, *_ in self.sentinel_stubs}
        order = {g: i for i, (g, _) in enumerate(SENTINEL_STUBS)}
        stubs_line = "; ".join(
            f"{g} {_census_name(rel, 200)}: yield {n}, blocks read {b}, placed {p}"
            for g, rel, n, b, p in sorted(self.sentinel_stubs, key=lambda x: (order[x[0]], x[1]))) or "none found"
        absent = [g for g, _ in SENTINEL_STUBS if g not in found]
        out.append(f"  sentinel stubs: {stubs_line}" + (f"; not found: {', '.join(absent)}" if absent else ""))
        if toks is not None:
            out.append("  sentinel symbols in the loaded set: " + ", ".join(
                f"{s} {'yes' if s in toks else 'no'}" for s in SDK_SENTINELS))
        return out


def _sdk_tokens_read(sdk, census):
    """Symbols the SDK text stubs export, from their placed export lists only.

    Current version 4 stubs state targets, older ones state archs, and both are read. A block
    contributes only when its own targets list holds the exact entry arm64-ios or arm64-ios
    carrying only a numeric version, or its own archs list holds the exact entry arm64; a block
    stating both must satisfy both. Nothing defaults
    to arm64: an unplaced block, a bare list before any section or outside a block, file level
    placement a block does not restate, armv7-ios, arm64-ios-simulator, and x86_64 all
    contribute nothing, and arm64e-ios places only under the repair28 document rule as repair32
    accounts it whole in one judgment in the module words, once per document from the parsed file level entries,
    the parsed blocks, the parser info record of the exports and reexports blocks, the
    whole accounting of every line and node, and the census placement scan of that
    document: tbd-version 4, file level arm64e-ios exactly, no accepted arm64 entry anywhere
    gate visible in any section or placement form, no ambiguity, no unread targets or archs
    key, and no line or node unaccounted or blocking, a plain scalar holding a mapping
    indicator anywhere in it included and no other section collector judging beside the
    accounting, the
    block restating arm64e-ios exactly as
    its only placement key, arm64e.x1-ios never alone. Comments are stripped first, an unquoted apostrophe included, and
    only keys at a block's own indentation are read, each other key skipped with its whole value,
    so a comment, a quoted or plain scalar, a flow or nested mapping, a block scalar, a nested
    sequence, and a duplicated known key each export and place nothing. This is the tapi shape,
    not a general YAML parser, stated plainly
    and a trailing comment hides no section. Exports and reexports sections are read; a stub's
    own undefineds never are. Weak Objective C classes count beside classes, ivars, and
    exception types, and class entries become the symbol names nm prints. A JSON stub or one
    stating tbd-version 5 or later fails the gate plainly by name: this parser does not read
    that shape, and silently yielding no tokens from it would be a false fail with no reason.
    Flow lists as tapi writes them read, and so does a block sequence indented under its key
    or, repair20, at the key's own column, under the same strict item rules. The standard document
    shape is read too: a document header (three dashes, alone or with its tapi tag) opens
    a document, a document end line (three dots alone, trailing space or comment included)
    closes the current block and section and is never appended to a block, an umbrella stub
    holding several documents is read document by document, and content standing after a
    document end or a directive with no following header, a header carrying anything but a
    tag, a flow or JSON document, and a top level key stated twice in one document, an
    exports section included, each refuse plainly by name. A top level key is read in the one
    bare tight spelling tapi writes, underscores included, and no other nonblank line at the
    start of its line is ever appended to an open section: a quoted, single quoted, spaced
    colon, tight value, complex, anchored, tagged, or otherwise unrecognized top level line
    refuses plainly by name, a section dash line at the start of its line aside, so a quoted or
    spaced undefineds or second exports key can never inherit exports and a stub's own
    undefineds are never read in any spelling. The same rule inside an export or reexport
    section: content before its first block, a line at or shallower than its dash column that
    is no dash there, a shallower dash, and any block line the block grammar cannot place, an
    indented section spelling included, refuse the whole stub. A tbd-version line in any
    spelling but the one read, a bare key with a plain integer, quoted value, quoted key,
    spaced colon, anchor, tag, or trailing words included, refuses rather than reading as no
    version, and 5 or later refuses by name in every document. A flow continuation at the
    start of its line or at the dash column is not the tapi shape and refuses in the safe
    direction; tapi indents its continuations. Blank lines and comments after
    a document end are ordinary. A stray junk line inside a block still makes that block
    refuses the stub, and an indented or decorated three dot or three dash line is no
    marker, because a marker stands at the start of its line. The limit is stated in the
    module words: stub list presence in the SDK as a whole, not per library proof.
    """
    toks = set()
    stubs = 0
    if census is None:
        census = _StubCensus(sdk)
    for root, _, files in os.walk(sdk):
        for f in sorted(files):
            if not f.endswith('.tbd'):
                continue
            stubs += 1
            _check_deadline(f'reading SDK stub {stubs}')
            if stubs % 500 == 0:
                print(f'  progress: reading SDK stub {stubs}, {len(toks)} exported symbols so far', flush=True)
            path = os.path.join(root, f)
            census.begin(path)
            with open(path, errors='replace') as fh:
                raw = fh.read()
            text = _strip_stub_comments(raw)
            if text.lstrip().startswith('{'):
                raise SystemExit(
                    f"FAIL CLOSED: the SDK stub {path} is JSON or tbd-version 5 or later, "
                    "a shape this parser does not read; refusing to read it as no symbols. "
                    "A stated parser rule is owed before this SDK can clear."
                )
            # Export and reexport sections only, split into their dash blocks, document by
            # document. Lines before any section, header placement included, and lists
            # outside a block contribute nothing. A document header or end line closes the
            # current block and section and is never appended to a block, so the last block
            # of a standard tapi stub is read, not discarded as a stray line.
            blocks, section, current, dash_indent = [], None, None, None
            seen_top, in_document = set(), True
            # Census only, repair19: which document each block stands in, each document's
            # version, tag, and file level placement entries. None of it changes what is read
            # or refused; file level placement is counted, never inherited.
            doc, doc_seen, doc_version, doc_tag, doc_place = 0, set(), {}, {}, {}
            block_docs, file_list = [], None
            # Repair29, one judgment in repair32: each document's own lines, for the census
            # placement scan and the whole document accounting of that one document. No other
            # section collector stands here, so no content before a dash, first dash column,
            # or later dash state can judge a mapping, subtree, or sequence the accounting
            # has already read, in either direction. A block in another section exports
            # nothing here and refuses nothing; its lines speak to eligibility only through
            # that accounting and the census evidence beside it.
            doc_lines = {}
            for line in text.splitlines():
                if not line.strip():
                    continue
                if line == '...':
                    # The YAML document end tapi writes. Comments and trailing space were
                    # stripped above, so this is the marker alone at the start of its line.
                    section, current, dash_indent, in_document = None, None, None, False
                    file_list = None
                    continue
                if re.match(r"^---(?:\s|$)", line):
                    if not re.match(r"^---(?:\s+![A-Za-z0-9_!./-]+)?$", line):
                        raise SystemExit(
                            f"FAIL CLOSED: the SDK stub {path} carries a document header holding "
                            "more than a tapi tag, a shape this parser does not read; refusing to guess at it."
                        )
                    section, current, dash_indent = None, None, None
                    seen_top, in_document = set(), True
                    doc += 1
                    doc_tag[doc] = line[3:].strip() or 'no tag'
                    file_list = None
                    continue
                if re.match(r"^%[A-Za-z]", line):
                    # A YAML directive stands between documents and owes a header after it.
                    section, current, dash_indent, in_document = None, None, None, False
                    file_list = None
                    continue
                if not in_document:
                    raise SystemExit(
                        f"FAIL CLOSED: the SDK stub {path} carries content after a document end "
                        "or directive with no following document header; refusing to append it to "
                        "the document before it or read it as a document of its own."
                    )
                doc_seen.add(doc)
                doc_lines.setdefault(doc, []).append(line)
                if line.startswith('{'):
                    raise SystemExit(
                        f"FAIL CLOSED: the SDK stub {path} holds a flow or JSON document, a shape "
                        "this parser does not read; refusing to read it as no symbols."
                    )
                top = re.match(r"^([A-Za-z_][A-Za-z0-9_-]*):(?:\s+(.*))?$", line)
                if top:
                    if top.group(1) in seen_top:
                        raise SystemExit(
                            f"FAIL CLOSED: the SDK stub {path} states the top level key "
                            f"{top.group(1)} twice in one document; refusing to guess which one wins."
                        )
                    seen_top.add(top.group(1))
                    census.top_keys[top.group(1)] += 1
                    file_list = None
                    if top.group(1) == 'tbd-version':
                        # Every document counts, and only the plain integer tapi writes is
                        # read. A quoted, anchored, tagged, decimal, signed, empty, or
                        # trailing word value refuses here; a quoted or spaced key never
                        # reaches here, because the unrecognized top level line rule below
                        # refuses it. No spelling reads as no version.
                        value = (top.group(2) or '').strip()
                        if not re.fullmatch(r"\d+", value):
                            raise SystemExit(
                                f"FAIL CLOSED: the SDK stub {path} states tbd-version in a "
                                "spelling this parser does not read, a plain integer only; "
                                "refusing to read it as no version."
                            )
                        if int(value) >= 5:
                            raise SystemExit(
                                f"FAIL CLOSED: the SDK stub {path} is JSON or tbd-version "
                                f"{value}, a shape this parser does not read; refusing to "
                                "read it as no symbols. A stated parser rule is owed before "
                                "this SDK can clear."
                            )
                        doc_version[doc] = value
                    if top.group(1) in ('targets', 'archs'):
                        # Census only: the file level placement list, flow or block sequence.
                        value = (top.group(2) or '').strip()
                        if value.startswith('['):
                            file_list = (top.group(1), [value], _FlowContext())
                            file_list[2].feed(value)
                            if not file_list[2].is_open():
                                census.file_level(doc_place, doc, file_list)
                                file_list = None
                    # A section tapi writes stands alone on its line. A value after the
                    # colon is some other shape, and dash lines under it read as nothing.
                    section = top.group(1) if not (top.group(2) or '').strip() else None
                    current, dash_indent = None, None
                    continue
                if line[0] not in ' \t' and not (section is not None and re.match(r"-(?:\s|$)", line)):
                    # No unrecognized line at the start of its line is appended to an open
                    # section or skipped: quoted, spaced, tight, complex, anchored, and
                    # tagged keys, a scalar, and a flow continuation there all refuse, so
                    # nothing after one can inherit exports. A section's own dash line at
                    # the start of its line is the one ordinary shape left.
                    raise SystemExit(
                        f"FAIL CLOSED: the SDK stub {path} carries a top level line this "
                        f"parser cannot place, {line.strip()!r}; a quoted, spaced, complex, "
                        "or otherwise unrecognized key spelling refuses plainly rather than "
                        "leaving the section before it open."
                    )
                if section not in ('exports', 'reexports'):
                    # Census only: a wrapped file level flow list, or a file level placement
                    # written as a block sequence. Read for counting, then skipped as before.
                    if file_list is not None:
                        file_list[1].append(line.strip())
                        file_list[2].feed('\n' + line.strip())
                        if not file_list[2].is_open():
                            census.file_level(doc_place, doc, file_list)
                            file_list = None
                    elif section in ('targets', 'archs'):
                        item = re.match(r"^\s*-\s+(\S+)$", line)
                        if item:
                            census.file_level(doc_place, doc, (section, ['[' + item.group(1) + ']'], None))
                    continue
                dash = re.match(r"^( *)-(?:\s|$)", line)
                if dash_indent is None and not dash:
                    raise SystemExit(
                        f"FAIL CLOSED: the SDK stub {path} carries content in its {section} "
                        "section before its first block, a shape this parser cannot place; "
                        "refusing the stub rather than guessing where the section starts."
                    )
                if dash and dash_indent is None:
                    dash_indent = len(dash.group(1))
                if dash and len(dash.group(1)) == dash_indent:
                    current = []
                    blocks.append(current)
                    block_docs.append((doc, section))
                elif dash and len(dash.group(1)) < dash_indent:
                    raise SystemExit(
                        f"FAIL CLOSED: the SDK stub {path} carries a dash line shallower "
                        f"than its {section} blocks; refusing the stub rather than placing it."
                    )
                elif not (dash and len(dash.group(1)) > dash_indent) and len(line) - len(line.lstrip(' ')) <= dash_indent:
                    # An indented or tabbed section spelling at or shallower than the dash
                    # column, and any other such line, is no block content.
                    raise SystemExit(
                        f"FAIL CLOSED: the SDK stub {path} carries a line at or shallower "
                        f"than its {section} dash column this parser cannot place, "
                        f"{line.strip()!r}; refusing the stub rather than leaving the "
                        "section open under it."
                    )
                # A deeper dash is a nested sequence inside the current block, never a new
                # block, so its targets and symbols are skipped with the key that holds them.
                if current is not None:
                    current.append(line)
            stub_toks = set()
            placed_blocks = 0
            # Repair28: every block is parsed, and any refusal raised, before any block is
            # placed, because the arm64e document rule must see the whole document first, a
            # later block included. Repair29, one judgment in repair32: a candidate document
            # is read once by the census placement scan itself, evidence asked for, the whole
            # document accounting standing in that same evidence, so eligibility sees every
            # section and placement form the census can print, every placement key stated and
            # unread, and every line the accounting blocks, with no other section collector
            # record beside it. The parser info records below are the exports and reexports
            # blocks only, the existing plain refusal grammar. A refused stub's pending
            # census rolls back whole either way, so no count changes.
            parsed_blocks = []
            for block, (block_doc, block_section) in zip(blocks, block_docs):
                info = {}
                lists = _tbd_lists(block, info)
                if lists is None:
                    raise SystemExit(
                        f"FAIL CLOSED: the SDK stub {path} carries an export or reexport "
                        "block line this parser cannot place, a stray, quoted key, indented "
                        "section spelling, flow mapping block, or unclosed value included; "
                        "refusing the whole stub rather than reading the blocks after it "
                        "as exports."
                    )
                parsed_blocks.append((block_doc, block_section, lists, info))
            arm64e_docs = set()
            for d in doc_seen:
                evidence = []
                if doc_version.get(d) == "4" and ("targets", "arm64e-ios") in doc_place.get(d, ()):
                    _placement_entries("\n".join(doc_lines.get(d, ())), evidence)
                if _arm64e_document(
                        doc_version.get(d), doc_place.get(d, ()),
                        [lists for bd, _, lists, _ in parsed_blocks if bd == d],
                        [info for bd, _, _, info in parsed_blocks if bd == d], evidence):
                    arm64e_docs.add(d)
            for block_doc, block_section, lists, info in parsed_blocks:
                placed = None
                for key, entries in lists:
                    if key in ('targets', 'archs'):
                        mine = any(_entry_places(key, e) for e in entries)
                        placed = mine if placed is None else (placed and mine)
                fallback = bool(not placed and placed is not None and block_doc in arm64e_docs
                                and _arm64e_block_places(lists, info))
                if fallback:
                    placed = True
                census.block(block_section, lists, info, placed, doc_place.get(block_doc, ()), fallback)
                if not placed:
                    continue
                placed_blocks += 1
                for key, entries in lists:
                    if key in ('targets', 'archs'):
                        continue
                    for e in entries:
                        if key in ('objc-classes', 'weak-objc-classes', 'objc-weak-classes'):
                            stub_toks.add(f'_OBJC_CLASS_$_{e}')
                            stub_toks.add(f'_OBJC_METACLASS_$_{e}')
                        elif key == 'objc-ivars':
                            stub_toks.add(f'_OBJC_IVAR_$_{e}')
                        elif key == 'objc-eh-types':
                            stub_toks.add(f'_OBJC_EHTYPE_$_{e}')
                        else:
                            stub_toks.add(e)
            toks |= stub_toks
            census.placement(text)
            census.end(path, doc_seen, doc_version, doc_tag, len(stub_toks), len(blocks), placed_blocks, len(toks))
            # After each stub whole, the last one included: a stub parse that crossed the
            # deadline fails here, never carries its tokens into a later CLEAR.
            _check_deadline(f'after reading SDK stub {stubs}')
    _check_deadline('after reading the SDK stubs')
    return toks, stubs


def sdk_tokens(sdk, census=None):
    """The stub read above, with the census kept honest on a stop, repair20: a refused stub,
    a deadline inside one, or any other stop rolls that stub's pending census counts back
    before the refusal travels, so the partial census covers exactly the stubs read whole
    before it, one basis for every count. A stub read whole before a later deadline stays
    counted, because it was read whole."""
    if census is None:
        census = _StubCensus(sdk)
    try:
        return _sdk_tokens_read(sdk, census)
    except BaseException:
        census.discard_current()
        raise

def in_sdk(sym, toks):
    return sym in toks

class _Parser(argparse.ArgumentParser):
    def error(self, message):
        # A refused command line is a gate failure with a report where the path is known,
        # never a bare argparse exit with no record.
        raise SystemExit(f'FAIL CLOSED: the symbol check command line was refused: {message}')


def _main_inner():
    argv = sys.argv[1:]
    lines = []
    # The report path is read first, in either spelling, so every refusal below can write it.
    for i, arg in enumerate(argv):
        if arg == '--report' and i + 1 < len(argv):
            _STATE.update(report=argv[i + 1], lines=lines)
        elif arg.startswith('--report='):
            _STATE.update(report=arg.split('=', 1)[1], lines=lines)
    _STATE.setdefault('lines', lines)
    # A deadline value standing after its flag is joined to it, so a spelling beginning with
    # a dash, -inf included, is read as the value it is and refused by the bound below,
    # never mistaken for another option.
    joined, i = [], 0
    while i < len(argv):
        if argv[i] == '--deadline-seconds' and i + 1 < len(argv):
            joined.append(f'--deadline-seconds={argv[i + 1]}')
            i += 2
        else:
            joined.append(argv[i])
            i += 1
    ap = _Parser()
    ap.add_argument('ipa')
    ap.add_argument('--sdk', default=None)
    ap.add_argument('--report', default=None)
    # Read as text, not argparse float: an invalid spelling must fail closed with the report
    # file written where the report path is known, not as an argparse exit with no record.
    ap.add_argument('--deadline-seconds', default=OVERALL_DEADLINE_SECONDS)
    a = ap.parse_args(joined)
    _STATE.update(report=a.report, lines=lines)
    try:
        deadline_seconds = float(a.deadline_seconds)
    except (TypeError, ValueError, OverflowError):
        raise SystemExit(
            f'FAIL CLOSED: the overall time bound {a.deadline_seconds!r} is not a positive '
            f'number of seconds at or under {OVERALL_DEADLINE_SECONDS}'
        )
    _bound(deadline_seconds, OVERALL_DEADLINE_SECONDS, 'overall time')
    _STATE.update(deadline=time.monotonic() + deadline_seconds)
    # Flushed, every line: a pipe block buffers plain print, so a long check can show no
    # output at all until it ends, as the December 15, 2026 run showed none for 58 minutes.
    say = lambda s='': (print(s, flush=True), lines.append(s))
    sdk = a.sdk or run(['xcrun', '--sdk', 'iphoneos', '--show-sdk-path']).strip()

    def fail(message):
        say(f'RESULT: FAIL CLOSED. {message}')
        if a.report:
            with open(a.report, 'w') as fh:
                fh.write('\n'.join(lines) + '\n')
        return 1

    if not os.path.isdir(sdk):
        return fail(f'the SDK path {sdk} is not a directory, so no SDK symbols can be read')
    work = tempfile.mkdtemp(prefix='ipa-check-')
    try:
        with zipfile.ZipFile(a.ipa) as z:
            names = z.namelist()
            if len(set(names)) != len(names):
                return fail('the archive holds a duplicate entry name, so its app is ambiguous')
            z.extractall(work)
    except (OSError, zipfile.BadZipFile) as err:
        return fail(f'the IPA cannot be read as a zip archive: {err}')
    _check_deadline('after extracting the IPA')
    # Exactly one app anywhere, and it is the named LabelLeaf app. Identity, bundle and symbols
    # must all come from this same app; directory listing order never picks one.
    app_paths = set()
    for name in names:
        parts = name.split('/')
        for i, part in enumerate(parts):
            # .APP counts; .appex does not. Only a directory component is an app bundle: a
            # resource FILE whose name ends in .app, the last component with nothing after it,
            # is not a second app, while an .app directory or one holding anything counts.
            if i < len(parts) - 1 and part.lower().endswith('.app'):
                app_paths.add('/'.join(parts[:i + 1]))
    say(f'IPA: {a.ipa}')
    say(f'SDK: {sdk}')
    if app_paths != {'Payload/LabelLeaf.app'}:
        return fail(f'expected exactly one app, Payload/LabelLeaf.app, found {sorted(app_paths) or "none"}')
    app = os.path.join(work, 'Payload', 'LabelLeaf.app')
    say('App: LabelLeaf.app')
    for required in ('Info.plist', 'LabelLeaf'):
        p = os.path.join(app, required)
        if not os.path.isfile(p) or os.path.islink(p) or os.path.getsize(p) == 0:
            return fail(f'Payload/LabelLeaf.app/{required} is missing, a link, or empty')
    try:
        with open(os.path.join(app, 'Info.plist'), 'rb') as fh:
            plist = plistlib.load(fh)
    except Exception as err:
        return fail(f'the finished Info.plist cannot be parsed as a plist: {err}')
    if not isinstance(plist, dict):
        return fail('the finished Info.plist is not a plist dictionary')
    if plist.get('CFBundleExecutable') != 'LabelLeaf':
        return fail(f"CFBundleExecutable is {plist.get('CFBundleExecutable')!r}, not LabelLeaf, so the named executable is not bound to the plist")
    if plist.get('CFBundleIdentifier') != 'com.gatheringmoss.labelleaf':
        return fail(f"CFBundleIdentifier is {plist.get('CFBundleIdentifier')!r}, not com.gatheringmoss.labelleaf")
    family = plist.get('UIDeviceFamily')
    if not (isinstance(family, list) and len(family) == 1 and type(family[0]) is int and family[0] == 1):
        return fail(f'UIDeviceFamily on the finished IPA is {family!r}, not exactly the integer list [1]')
    say('Info.plist: CFBundleExecutable LabelLeaf, bundle com.gatheringmoss.labelleaf, UIDeviceFamily [1]')
    executable = os.path.join(app, 'LabelLeaf')
    if not is_macho(executable):
        return fail('the LabelLeaf executable inside Payload/LabelLeaf.app is not a Mach-O binary')
    _check_deadline('after reading the app identity')

    say('Reading the shipped binaries, one file call per file and one nm call per binary each way.')
    bins = []  # (label, path)
    for root, _, files in os.walk(app):
        for f in sorted(files):
            p = os.path.join(root, f)
            _check_deadline('walking the shipped app')
            if os.path.islink(p) or '_CodeSignature' in p:
                _check_deadline('after walking a shipped file')
                continue
            if is_macho(p):
                bins.append((os.path.relpath(p, app), p))
            _check_deadline('after walking a shipped file')
    _check_deadline('after walking the shipped app')
    bins.sort()
    say(f'Mach-O binaries checked: {len(bins)}')
    if len(bins) < 1 or executable not in [p for _, p in bins]:
        return fail('at least one Mach-O binary is required, and it must include the LabelLeaf executable')

    defined = {}  # unambiguous binary name -> set of defined symbols
    alias_owner = {}  # name -> the one shipped binary that may answer to it
    all_defined = set()
    for rel, p in bins:
        _check_deadline(f'reading defined symbols of {rel}')
        print(f'  progress: defined symbols, {rel}', flush=True)
        d = parse_defined(run(['nm', '-m', '-g', '-U', '-arch', 'arm64', p]), p)
        if not d:
            return fail(f'nm parsed no defined external symbols for {rel}')
        name = os.path.basename(p)
        # nm prints a short library name, not a binary identity: a framework binary by its
        # basename, a dylib with or without its suffix, and a versioned libFoo.1.dylib also
        # as libFoo.1 or libFoo. Those spellings bind to this one binary, and no looser alias
        # is invented. If two distinct shipped binaries claim one name, the short name cannot
        # say which one the loader bound, so the gate refuses with both paths named instead
        # of merging them into one defined set and calling the union a named binary. A real
        # export that truly ships two binaries under one short name would stop here in the
        # safe direction and need binding by install name, a stated rule, never a merge.
        aliases = {name, re.sub(r'\.(dylib|a)$', '', name)}
        versioned = re.match(r'^(.+?)\.\d+(?:\.\d+)*\.dylib$', name)
        if versioned:
            aliases.add(versioned.group(1))
        for alias in aliases:
            if alias in alias_owner and alias_owner[alias] != rel:
                return fail(
                    f'the library name {alias} is ambiguous: {alias_owner[alias]} and {rel} both answer to it, '
                    'and the short name nm prints cannot say which binary the loader bound'
                )
            alias_owner[alias] = rel
            defined[alias] = d
        all_defined |= d
        _check_deadline(f'after reading defined symbols of {rel}')
    _check_deadline('after reading the defined symbols')
    say(f'Defined external symbols parsed: {len(all_defined)}')
    if not all_defined:
        return fail('no defined external symbols were parsed from the shipped binaries')

    say('Reading the SDK text stubs, every stub, every placed export list.')
    census = _StubCensus(sdk)
    try:
        toks, stubs = sdk_tokens(sdk, census)
    except SystemExit as err:
        # Repair19: a refused stub or an expired deadline still leaves what was read, so the
        # next decision has evidence. The refusal itself follows, as before.
        if not isinstance(err.code, int):
            for line in census.report():
                say(line)
        raise
    _check_deadline('after the SDK stub phase')
    say(f'SDK text stubs read: {stubs}')
    say(f'SDK exported symbols loaded: {len(toks)}')
    # Repair19: the census, always, before any verdict on the SDK or the app.
    for line in census.report(toks):
        say(line)
    missing = [s for s in SDK_SENTINELS if s not in toks]
    if missing:
        # Repair19: the self test. Never thousands of unresolved app symbols, never a pass.
        # Repair20: no stubs at all and stubs yielding no symbols are this same failure, in
        # these words, with every missing sentinel named; the older generic empty SDK error
        # stood before it and named neither.
        empty = ('The SDK holds no text stubs. ' if stubs < 1 else
                 'The stubs yielded no exported symbols. ' if not toks else '')
        return fail(
            f'SDK parser failure, not an app symbol verdict: {len(toks)} exported symbols were '
            f'loaded from {stubs} stubs and the sentinel symbols {", ".join(missing)} are not '
            f'among them. {empty}Every iPhoneOS SDK exports them, so the stub parser did not '
            "read this SDK's stub shape. The stub census above names what it read. No app "
            'symbol was resolved, and a stated parser rule is owed before this SDK can clear.'
        )
    bad, watched = [], []
    total = 0
    special = 0
    for rel, p in bins:
        _check_deadline(f'resolving undefined symbols of {rel}')
        print(f'  progress: undefined symbols, {rel}', flush=True)
        undefined = parse_undefined(run(['nm', '-m', '-u', '-arch', 'arm64', p]), p)
        if not undefined:
            return fail(f'nm parsed no undefined lines for {rel}')
        for sym, lib, weak in undefined:
            if weak:
                continue
            total += 1
            if sym == WATCH:
                watched.append((rel, lib))
            if lib in ('flat namespace', 'dynamically looked up'):
                # Resolved like any other strong reference, never skipped into CLEAR. A flat
                # namespace reference still has to bind at load, and a dynamically looked up
                # one this gate cannot find stops the build for a stated decision.
                special += 1
                if sym in all_defined or in_sdk(sym, toks):
                    continue
                bad.append((rel, sym, lib))
                continue
            if lib and lib in defined:
                # Two level namespace: the named shipped binary itself, nothing else.
                if sym in defined[lib]:
                    continue
                bad.append((rel, sym, lib + ' (named shipped binary does not define it)'))
                continue
            if lib:
                # A named library that did not ship is a system claim: SDK export lists only.
                if in_sdk(sym, toks):
                    continue
                bad.append((rel, sym, lib))
                continue
            if sym in all_defined or in_sdk(sym, toks):
                continue
            bad.append((rel, sym, lib))
        _check_deadline(f'after resolving undefined symbols of {rel}')
    _check_deadline('after resolving the undefined symbols')
    say(f'Strong undefined symbols examined: {total}')
    say(f'Flat namespace or dynamically looked up strong references, each resolved, none skipped: {special}')
    if total < 1:
        return fail('no strong undefined symbols were examined, so this gate read no launch references at all')
    say()
    say(f'Watched symbol {WATCH}:')
    if not watched:
        say('  no binary in this app references it (gone from ExpoModulesCore, or never referenced)')
    for rel, lib in watched:
        ok = WATCH in all_defined
        say(f'  referenced by {rel} from {lib}; defined by a shipped binary: {"yes" if ok else "NO"}')
    say()
    if bad:
        say(f'UNRESOLVED ({len(bad)}): the loader would refuse to launch this build.')
        for rel, sym, lib in bad:
            say(f'  {rel}: {sym} (expected in {lib})')
        result = 1
    else:
        # Immediately before CLEAR: no phase above, however it ended, can carry an expired
        # check into this line.
        _check_deadline('immediately before the CLEAR result')
        say('RESULT: CLEAR. Every strong undefined symbol resolves as the loader binds it: a named shipped binary defines its own, a named system library is in the SDK export lists, and flat namespace, dynamically looked up, and unnamed references resolve in the shipped binaries or the SDK lists. SDK evidence is stub list presence, not per library or reexport proof.')
        result = 0
    if a.report:
        with open(a.report, 'w') as fh:
            fh.write('\n'.join(lines) + '\n')
    if result == 0:
        # And before the success return itself. If the deadline crossed while the report was
        # written, main rewrites that report as a failure with no CLEAR line in it.
        _check_deadline('immediately before the success return')
    return result



def main():
    """A gate failure always leaves its report, unrecognized tool output included."""
    try:
        return _main_inner()
    except SystemExit as err:
        if isinstance(err.code, int):
            raise
        message = str(err.code)
    except Exception as err:  # never a traceback read as a pass, and never no record
        message = f'FAIL CLOSED: {type(err).__name__}: {err}'
    print(message, flush=True)
    # A failure report never carries a CLEAR line, even one written just before the deadline
    # check that refused the success return. No mixed report leaves this process.
    lines = [line for line in _STATE.get('lines', []) if not line.startswith('RESULT: CLEAR.')]
    if message not in lines:
        lines.append(message)
    lines.append('RESULT: FAIL CLOSED. See the failure above; no symbol claim is made for this artifact.')
    print(lines[-1], flush=True)
    if _STATE.get('report'):
        with open(_STATE['report'], 'w') as fh:
            fh.write('\n'.join(lines) + '\n')
    return 1


if __name__ == '__main__':
    sys.exit(main())
