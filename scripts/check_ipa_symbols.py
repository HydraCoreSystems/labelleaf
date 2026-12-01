#!/usr/bin/env python3
"""Cross framework undefined symbol check for a finished IPA.

A launch crash in a sibling app (Guideline 2.1) was the system loader refusing to start the app because
ExpoModulesCore.framework referenced _OBJC_CLASS_$_RCTStatusBarAppearance and the shipped React.framework
did not define it. This script reproduces what the loader checks, on the built artifact, not the source tree:
every undefined symbol in every Mach-O binary inside the app must be defined by the dylib it names (or by
another shipped binary), or be exported by the iOS SDK for a system library. Anything left over fails the check.

Usage: check_ipa_symbols.py path/to/App.ipa [--sdk /path/to/iPhoneOS.sdk] [--report out.txt]
Needs macOS tools: nm, file (both ship with Xcode). Exit code 0 means clear, 1 means unresolved symbols.
"""
import argparse, os, re, subprocess, sys, tempfile, zipfile

WATCH = '_OBJC_CLASS_$_RCTStatusBarAppearance'


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, errors='replace').stdout


def is_macho(path):
    out = run(['file', '-b', path])
    return 'Mach-O' in out


def parse_defined(nm_text):
    """Names defined by a binary from `nm -m -g -U` output."""
    out = set()
    for line in nm_text.splitlines():
        m = re.match(r'^\s*[0-9a-f]+ \((?!undefined)[^)]*\) (?:weak |private )?external (\S+)', line)
        if m:
            out.add(m.group(1))
    return out


def parse_undefined(nm_text):
    """(symbol, library or None) for strong undefined symbols from `nm -m -u` output. Weak references are skipped."""
    out = []
    for line in nm_text.splitlines():
        m = re.search(r'\(undefined\) (weak )?external (\S+)(?: \(from ([^)]+)\))?', line)
        if m and not m.group(1):
            out.append((m.group(2), m.group(3)))
    return out


def sdk_tokens(sdk):
    """Every symbol name the SDK's text stubs export, as one set of bare tokens."""
    toks = set()
    word = re.compile(r"[_A-Za-z$][\w$.@]*")
    for root, _, files in os.walk(sdk):
        for f in files:
            if f.endswith('.tbd'):
                with open(os.path.join(root, f), errors='replace') as fh:
                    toks.update(word.findall(fh.read()))
    return toks


def in_sdk(sym, toks):
    if sym in toks:
        return True
    for pre in ('_OBJC_CLASS_$_', '_OBJC_METACLASS_$_', '_OBJC_EHTYPE_$_'):
        if sym.startswith(pre) and sym[len(pre):] in toks:
            return True
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('ipa')
    ap.add_argument('--sdk', default=None)
    ap.add_argument('--report', default=None)
    a = ap.parse_args()
    sdk = a.sdk or run(['xcrun', '--sdk', 'iphoneos', '--show-sdk-path']).strip()
    lines = []
    say = lambda s='': (print(s), lines.append(s))

    work = tempfile.mkdtemp(prefix='ipa-check-')
    with zipfile.ZipFile(a.ipa) as z:
        z.extractall(work)
    apps = [d for d in os.listdir(os.path.join(work, 'Payload')) if d.endswith('.app')]
    app = os.path.join(work, 'Payload', apps[0])
    say(f'IPA: {a.ipa}')
    say(f'App: {apps[0]}')
    say(f'SDK: {sdk}')

    bins = []  # (label, path)
    for root, _, files in os.walk(app):
        for f in files:
            p = os.path.join(root, f)
            if os.path.islink(p) or '_CodeSignature' in p:
                continue
            if is_macho(p):
                bins.append((os.path.relpath(p, app), p))
    say(f'Mach-O binaries checked: {len(bins)}')

    defined = {}  # binary basename (framework name) -> set of defined symbols
    all_defined = set()
    for rel, p in bins:
        d = parse_defined(run(['nm', '-m', '-g', '-U', '-arch', 'arm64', p]))
        name = os.path.basename(p)
        defined.setdefault(name, set()).update(d)
        all_defined |= d

    toks = sdk_tokens(sdk)
    say(f'SDK symbol tokens loaded: {len(toks)}')
    bad, elsewhere, watched = [], [], []
    total = 0
    for rel, p in bins:
        for sym, lib in parse_undefined(run(['nm', '-m', '-u', '-arch', 'arm64', p])):
            total += 1
            if sym == WATCH:
                watched.append((rel, lib))
            if lib in ('flat namespace', 'dynamically looked up'):
                continue
            if lib and lib in defined and sym in defined[lib]:
                continue
            if sym in all_defined:
                if lib and lib in defined:
                    elsewhere.append((rel, sym, lib))
                continue
            if in_sdk(sym, toks):
                continue
            bad.append((rel, sym, lib))
    say(f'Strong undefined symbols examined: {total}')
    say()
    say(f'Watched symbol {WATCH}:')
    if not watched:
        say('  no binary in this app references it (gone from ExpoModulesCore, or never referenced)')
    for rel, lib in watched:
        ok = WATCH in all_defined
        say(f'  referenced by {rel} from {lib}; defined by a shipped binary: {"yes" if ok else "NO"}')
    say()
    if elsewhere:
        say(f'Found in a different shipped binary than the one named ({len(elsewhere)}), listed for review:')
        for rel, sym, lib in elsewhere[:50]:
            say(f'  {rel}: {sym} (named {lib})')
        say()
    if bad:
        say(f'UNRESOLVED ({len(bad)}): the loader would refuse to launch this build.')
        for rel, sym, lib in bad:
            say(f'  {rel}: {sym} (expected in {lib})')
        result = 1
    else:
        say('RESULT: CLEAR. Every strong undefined symbol resolves inside the shipped binaries or the iOS SDK.')
        result = 0
    if a.report:
        with open(a.report, 'w') as fh:
            fh.write('\n'.join(lines) + '\n')
    return result


if __name__ == '__main__':
    sys.exit(main())
