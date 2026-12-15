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
its own placement and that placement includes this app: an exact arm64-ios entry in a version 4
targets list, or an exact arm64 entry in an older archs list. A block stating neither, a bare list
before any section, a list in a comment, and a block for armv7, arm64e, a simulator, or macOS
contribute nothing; no unplaced list defaults to arm64, and file level targets are never inherited
by a block that states none. A JSON stub or a stub stating tbd-version 5 or later is refused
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
import argparse, math, os, plistlib, re, subprocess, sys, tempfile, time, zipfile

_STATE = {}

WATCH = '_OBJC_CLASS_$_RCTStatusBarAppearance'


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


def _quote_starts(text, i):
    """A quote opens a YAML quoted scalar only at a token start. An apostrophe inside an
    unquoted word, as in a note reading don't, opens nothing, so a hash comment later on
    that line is still a comment and a symbols list in it exports nothing."""
    return text[i] in "'\"" and (i == 0 or text[i - 1] in " \t[,:{-\n")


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


def _skip_bracket(text, i):
    """Past a balanced flow list, quoted text and all, or the end of the text."""
    depth = 0
    while i < len(text):
        if text[i] in "'\"" and _quote_starts(text, i):
            i = _skip_quoted(text, i)
            continue
        if text[i] == "[":
            depth += 1
        elif text[i] == "]":
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return len(text)


class _FlowScan:
    """The flow state of a value, fed once, left to right, and asked at any line end.

    Repair16, and the reason is measured, not guessed. The check before this re-joined a
    wrapped flow list and re-scanned it from its first character, one Python function call
    per character, on every continuation line, so a list cost its lines times its length:
    a synthetic tapi symbols list of 500, 1000, and 2000 symbols handed the scanner
    1,346,850, 5,371,017, and 21,387,350 characters, four times the work for twice the list,
    and one real SDK stub list of a few tens of thousands of symbols is billions of character
    calls. This scanner holds exactly that state incrementally instead: bracket and brace
    depth outside quotes, a quote opening only at a token start, a backslash inside a double
    quoted scalar consuming the next character, and a doubled single quote staying inside its
    scalar, a quote standing last on a line included. The answer at any point is the old
    whole text answer for the text fed so far, its edge spellings included: an unterminated
    quoted scalar is open, a trailing backslash inside one is open, and a scalar whose last
    character is its own quote character reads closed, exactly as the whole text scan read
    it. Same grammar, same refusals, read once. Nothing is sampled, skipped, or loosened."""

    __slots__ = ("depth", "quote", "prev", "backslash", "single_pending")

    def __init__(self):
        self.depth, self.quote, self.prev = 0, None, None
        self.backslash = self.single_pending = False

    def feed(self, text):
        depth, quote, prev = self.depth, self.quote, self.prev
        backslash, single_pending = self.backslash, self.single_pending
        for c in text:
            if single_pending:
                single_pending = False
                if c == "'":
                    prev = c  # a doubled single quote, still inside its scalar
                    continue
                quote = None  # the pending quote closed it; this character stands outside
            if quote is not None:
                if backslash:
                    backslash = False
                elif quote == '"' and c == "\\":
                    backslash = True
                elif c == quote == "'":
                    single_pending = True  # closes, unless the next character doubles it
                elif c == quote:
                    quote = None
                prev = c
                continue
            if c in "'\"" and (prev is None or prev in " \t[,:{-\n"):
                quote = c
            elif c in "[{":
                depth += 1
            elif c in "]}":
                depth -= 1
            prev = c
        self.depth, self.quote, self.prev = depth, quote, prev
        self.backslash, self.single_pending = backslash, single_pending

    def is_open(self):
        if self.quote is not None:
            if self.backslash:
                return True
            if self.single_pending or self.prev == self.quote:
                return self.depth > 0
            return True
        return self.depth > 0


def _flow_open(text):
    """True while a flow list or mapping or a quoted scalar is still open outside quotes."""
    scan = _FlowScan()
    scan.feed(text)
    return scan.is_open()


def _tbd_lists(block):
    """The known flow lists of one block, from keys at the block's own indentation only.

    This is the tapi shape, read line by line, never a regex over the block text and never a
    general YAML parser. The dash line fixes the key column. A known key there contributes only
    when its value is one flow list, wrapped lines included, with nothing after its closing
    bracket and no nested unquoted list inside; entries split on commas outside quotes. Every
    other key is skipped with its whole value: a quoted or plain scalar, tight spelling included,
    a flow mapping, a block scalar, a nested mapping, and a block sequence each consume their
    continuation and more indented lines, so a symbols or targets list inside any of them exports
    and places nothing. A duplicated known key makes the block ambiguous and it contributes
    nothing, second symbols and second targets alike, the rest of the block still placed line
    by line first. A block that is not a mapping at its dash, a flow mapping included, refuses. Quoted strings spelling out a list stay string
    text, and a block sequence list contributes nothing in the safe direction. None, not an
    empty block, is a line this grammar cannot place at all, a stray, quoted key, flow mapping
    block, unclosed flow or quoted value, or content deeper than a closed flow or quoted value
    included: the caller refuses the whole stub by name, so an unrecognized section spelling
    appended to a block can never spoil only that block and let the dash lines after it inherit
    exports."""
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
        block_scalar = bool(re.match(r"^[|>](?:[+-]?\d*|\d*[+-]?)$", value))
        # The value is fed to the flow scanner once, line by line, never re-joined and
        # re-scanned per continuation line. The head character is the first character of the
        # stripped joined value, tracked as lines arrive: the value itself is stripped, every
        # continuation is stripped and nonblank, and a leading separator newline opens a quote
        # exactly where the stripped text would, so the scanner and the head answer what the
        # whole joined text answered.
        scan = _FlowScan()
        scan.feed(value)
        head = value[:1]
        while i < len(lines):
            deeper = len(lines[i]) - len(lines[i].lstrip(" ")) > key_indent
            if not deeper and (block_scalar or not scan.is_open()):
                break
            if deeper and not block_scalar and head and head in "[{'\"" and not scan.is_open():
                # Content under a flow list, mapping, or quoted scalar already closed is no
                # continuation this grammar can place, a section spelling included.
                return None
            stripped = lines[i].strip()
            parts.append(stripped)
            scan.feed("\n" + stripped)
            if not head:
                head = stripped[:1]
            i += 1
        if not block_scalar and scan.is_open():
            return None  # an unclosed flow or quoted value places nothing after it
        if key not in _TBD_KEYS:
            continue
        if key in seen:
            ambiguous = True  # still place every later line before contributing nothing
        seen.add(key)
        text = "\n".join(parts).strip()
        if block_scalar or not text.startswith("["):
            continue
        end = _skip_bracket(text, 0)
        if end > len(text) or text[end - 1:end] != "]" or text[end:].strip():
            continue
        body = text[1:end - 1]
        entries, cur, j, nested = [], "", 0, False
        if "'" not in body and '"' not in body:
            # No quote anywhere: the loop below could only split on commas and note a nested
            # opener, so that is what is done, whole, with no entry read any differently.
            entries, nested, j = body.split(","), "[" in body or "{" in body, len(body)
            cur = None
        while j < len(body):
            if body[j] in "'\"" and _quote_starts(body, j):
                stop = _skip_quoted(body, j)
                cur += body[j:stop]
                j = stop
                continue
            if body[j] in "[{":
                nested = True
            if body[j] == ",":
                entries.append(cur)
                cur = ""
            else:
                cur += body[j]
            j += 1
        if cur is not None:
            entries.append(cur)
        clean = []
        for e in entries:
            e = e.strip()
            if len(e) >= 2 and e[0] == e[-1] and e[0] in "'\"":
                e = e[1:-1].replace("''", "'") if e[0] == "'" else e[1:-1]
            if e:
                clean.append(e)
        if not nested:
            lists.append((key, clean))
    return [] if ambiguous else lists


def _strip_stub_comments(text):
    """YAML comments removed, quoted text kept. A comment can neither export a symbol nor hide
    a section: a symbols list after a hash reads as nothing, and an exports line with a trailing
    comment still opens its section. A hash inside a quoted scalar, or tight against a word, is
    not a comment opener in YAML and stays. A quote opens a scalar only at a token start, so an
    unquoted apostrophe earlier on a line cannot keep the comment after it."""
    out = []
    for line in text.splitlines():
        if "#" not in line:
            out.append(line.rstrip())  # no hash, so no comment can start on this line
            continue
        cut, i = len(line), 0
        while i < len(line):
            if line[i] in "'\"" and _quote_starts(line, i):
                i = _skip_quoted(line, i)
                continue
            if line[i] == "#" and (i == 0 or line[i - 1] in " \t"):
                cut = i
                break
            i += 1
        out.append(line[:cut].rstrip())
    return "\n".join(out)

def sdk_tokens(sdk):
    """Symbols the SDK text stubs export, from their placed export lists only.

    Current version 4 stubs state targets, older ones state archs, and both are read. A block
    contributes only when its own targets list holds the exact entry arm64-ios, or its own archs
    list holds the exact entry arm64; a block stating both must satisfy both. Nothing defaults
    to arm64: an unplaced block, a bare list before any section or outside a block, file level
    placement a block does not restate, armv7-ios, arm64e-ios, arm64-ios-simulator, and
    x86_64 all contribute nothing. Comments are stripped first, an unquoted apostrophe included, and
    only keys at a block's own indentation are read, each other key skipped with its whole value,
    so a comment, a quoted or plain scalar, a flow or nested mapping, a block scalar, a nested
    sequence, and a duplicated known key each export and place nothing. This is the tapi shape,
    not a general YAML parser, stated plainly
    and a trailing comment hides no section. Exports and reexports sections are read; a stub's
    own undefineds never are. Weak Objective C classes count beside classes, ivars, and
    exception types, and class entries become the symbol names nm prints. A JSON stub or one
    stating tbd-version 5 or later fails the gate plainly by name: this parser does not read
    that shape, and silently yielding no tokens from it would be a false fail with no reason.
    Flow lists as tapi writes them are the shape read; a block sequence list
    contributes nothing and stops the gate in the safe direction. The standard document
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
    for root, _, files in os.walk(sdk):
        for f in sorted(files):
            if not f.endswith('.tbd'):
                continue
            stubs += 1
            _check_deadline(f'reading SDK stub {stubs}')
            if stubs % 500 == 0:
                print(f'  progress: reading SDK stub {stubs}, {len(toks)} exported symbols so far', flush=True)
            path = os.path.join(root, f)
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
            for line in text.splitlines():
                if not line.strip():
                    continue
                if line == '...':
                    # The YAML document end tapi writes. Comments and trailing space were
                    # stripped above, so this is the marker alone at the start of its line.
                    section, current, dash_indent, in_document = None, None, None, False
                    continue
                if re.match(r"^---(?:\s|$)", line):
                    if not re.match(r"^---(?:\s+![A-Za-z0-9_!./-]+)?$", line):
                        raise SystemExit(
                            f"FAIL CLOSED: the SDK stub {path} carries a document header holding "
                            "more than a tapi tag, a shape this parser does not read; refusing to guess at it."
                        )
                    section, current, dash_indent = None, None, None
                    seen_top, in_document = set(), True
                    continue
                if re.match(r"^%[A-Za-z]", line):
                    # A YAML directive stands between documents and owes a header after it.
                    section, current, dash_indent, in_document = None, None, None, False
                    continue
                if not in_document:
                    raise SystemExit(
                        f"FAIL CLOSED: the SDK stub {path} carries content after a document end "
                        "or directive with no following document header; refusing to append it to "
                        "the document before it or read it as a document of its own."
                    )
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
            for block in blocks:
                lists = _tbd_lists(block)
                if lists is None:
                    raise SystemExit(
                        f"FAIL CLOSED: the SDK stub {path} carries an export or reexport "
                        "block line this parser cannot place, a stray, quoted key, indented "
                        "section spelling, flow mapping block, or unclosed value included; "
                        "refusing the whole stub rather than reading the blocks after it "
                        "as exports."
                    )
                placed = None
                for key, entries in lists:
                    if key in ('targets', 'archs'):
                        mine = 'arm64-ios' in entries if key == 'targets' else 'arm64' in entries
                        placed = mine if placed is None else (placed and mine)
                if not placed:
                    continue
                for key, entries in lists:
                    if key in ('targets', 'archs'):
                        continue
                    for e in entries:
                        if key in ('objc-classes', 'weak-objc-classes', 'objc-weak-classes'):
                            toks.add(f'_OBJC_CLASS_$_{e}')
                            toks.add(f'_OBJC_METACLASS_$_{e}')
                        elif key == 'objc-ivars':
                            toks.add(f'_OBJC_IVAR_$_{e}')
                        elif key == 'objc-eh-types':
                            toks.add(f'_OBJC_EHTYPE_$_{e}')
                        else:
                            toks.add(e)
            # After each stub whole, the last one included: a stub parse that crossed the
            # deadline fails here, never carries its tokens into a later CLEAR.
            _check_deadline(f'after reading SDK stub {stubs}')
    _check_deadline('after reading the SDK stubs')
    return toks, stubs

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
    toks, stubs = sdk_tokens(sdk)
    _check_deadline('after the SDK stub phase')
    say(f'SDK text stubs read: {stubs}')
    say(f'SDK exported symbols loaded: {len(toks)}')
    if stubs < 1 or not toks:
        return fail('the SDK holds no text stubs or yielded no exported symbols, so system symbols cannot be checked')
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
