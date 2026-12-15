import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR25. Both repair24 audits blocked on one structural context lifetime
// family and neither found a false CLEAR: comment stripping fed block lines through the shared
// flow context before deciding block context, so a plain block scalar key holding an opening
// bracket or brace raised flow depth and its body leaked an unclosed quote into the real lines
// after it; a line starting at flow depth zero got a fresh context, so a quoted scalar wrapped
// in block position lost its quote and a separated hash inside it dropped the following real
// list; and a malformed unclosed quote stayed in the context past the section it gave back.
// This repair decides block and flow context first, carries an open quoted scalar across its
// wrapped lines in block and flow alike, and bounds a stretch that never closes at the
// structure it gives back. Fresh spellings stand beside the exact audit shapes so a memorized
// string fix cannot pass. Machinery only, synthetic fixtures only: no runner, real SDK, real
// IPA, archive, or upload is proved here.
const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair25-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const plist =
  '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>' +
  "<key>CFBundleExecutable</key><string>LabelLeaf</string>" +
  "<key>CFBundleIdentifier</key><string>com.gatheringmoss.labelleaf</string>" +
  "<key>UIDeviceFamily</key><array><integer>1</integer></array></dict></plist>\n";

type Sdk = Record<string, string>;
type Nm = Record<string, { defined: string; undefined: string }>;
const def = (...syms: string[]) => syms.map((s) => `0000000100000000 (__TEXT,__text) external ${s}`).join("\n") + "\n";
const und = (...refs: Array<[string, string]>) =>
  refs.map(([s, lib]) => `         (undefined) external ${s} (from ${lib})`).join("\n") + "\n";
const SENTINEL_REFS: Array<[string, string]> = [
  ["_objc_msgSend", "libobjc"], ["_strlen", "libSystem"], ["_swift_once", "libswiftCore"],
  ["_OBJC_CLASS_$_NSString", "Foundation"],
];

/** The whole checker, run as the workflow runs it, against a fixture app whose nm and file are
 * stubbed per binary, LabelLeaf plus any named frameworks, and a fixture SDK written from paths. */
function runCheck(dir: string, sdkFiles: Sdk, nm: Nm, extraArgs: string[] = []) {
  const entries: Record<string, string> = { "Payload/LabelLeaf.app/Info.plist": plist };
  for (const name of Object.keys(nm)) {
    entries[name === "LabelLeaf" ? "Payload/LabelLeaf.app/LabelLeaf"
      : `Payload/LabelLeaf.app/Frameworks/${name}.framework/${name}`] = `synthetic ${name}\n`;
  }
  const stage = join(dir, "stage");
  for (const [name, body] of Object.entries(entries)) {
    mkdirSync(dirname(join(stage, name)), { recursive: true });
    writeFileSync(join(stage, name), body);
  }
  const ipa = join(dir, "LabelLeaf.ipa");
  const made = spawnSync("python3", ["-c",
    "import sys, zipfile\nstage, ipa, names = sys.argv[1], sys.argv[2], sys.argv[3:]\n" +
    "z = zipfile.ZipFile(ipa, 'w')\nfor n in names: z.write(stage + '/' + n, n)\nz.close()",
    stage, ipa, ...Object.keys(entries)], { encoding: "utf8", timeout: 60_000 });
  expect(made.status, made.stderr).toBe(0);
  const nmDir = join(dir, "nm"); const bin = join(dir, "bin"); const sdk = join(dir, "sdk");
  for (const d of [nmDir, bin, sdk]) mkdirSync(d, { recursive: true });
  for (const [name, body] of Object.entries(nm)) {
    writeFileSync(join(nmDir, `${name}.defined`), body.defined);
    writeFileSync(join(nmDir, `${name}.undefined`), body.undefined);
  }
  const base = 'for last in "$@"; do :; done\nbase=$(basename "$last")\n';
  writeFileSync(join(bin, "file"),
    `#!/usr/bin/env bash\n${base}if [ -f "$NM_DIR/$base.defined" ]; then echo "Mach-O 64-bit arm64"; else echo data; fi\n`,
    { mode: 0o755 });
  writeFileSync(join(bin, "nm"),
    `#!/usr/bin/env bash\n${base}case "$*" in *"-g -U"*) cat "$NM_DIR/$base.defined" ;; *) cat "$NM_DIR/$base.undefined" ;; esac\n`,
    { mode: 0o755 });
  for (const [rel, body] of Object.entries(sdkFiles)) {
    mkdirSync(dirname(join(sdk, rel)), { recursive: true });
    writeFileSync(join(sdk, rel), body);
  }
  const report = join(dir, "symbol-check.txt");
  const r = spawnSync("python3", [SCRIPT, ipa, "--sdk", sdk, "--report", report, ...extraArgs], {
    encoding: "utf8", timeout: 120_000, maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, NM_DIR: nmDir, PATH: `${bin}:${process.env.PATH ?? ""}` },
  });
  return { status: r.status, text: `${r.stdout ?? ""}${r.stderr ?? ""}`, reportPath: report,
           report: existsSync(report) ? readFileSync(report, "utf8") : "" };
}

/** sdk_tokens itself, many fixture SDKs in one process: the loaded set or the refusal, and the
 * census lines for each. */
const PY_TOKENS = [
  "import importlib.util, json, os, shutil, sys, tempfile",
  `spec = importlib.util.spec_from_file_location("symbols", ${JSON.stringify(SCRIPT)})`,
  "mod = importlib.util.module_from_spec(spec)",
  "spec.loader.exec_module(mod)",
  "cases = json.loads(sys.stdin.read())",
  "out = {}",
  "for name, files in cases.items():",
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair25-sdk-')",
  "    try:",
  "        for rel, body in files.items():",
  "            path = os.path.join(sdk, rel)",
  "            os.makedirs(os.path.dirname(path), exist_ok=True)",
  "            with open(path, 'w') as fh:",
  "                fh.write(body)",
  "        census = mod._StubCensus(sdk)",
  "        try:",
  "            toks, stubs = mod.sdk_tokens(sdk, census)",
  "            out[name] = {'ok': True, 'tokens': sorted(toks), 'census': census.report(toks)}",
  "        except SystemExit as err:",
  "            out[name] = {'ok': False, 'message': str(err.code).replace(sdk, '<sdk>'), 'census': census.report()}",
  "    finally:",
  "        shutil.rmtree(sdk)",
  "print(json.dumps(out))",
].join("\n");
type Read = { ok: boolean; tokens?: string[]; message?: string; census: string[] };
function readSdks(cases: Record<string, Sdk>): Record<string, Read> {
  const r = spawnSync("python3", ["-c", PY_TOKENS], {
    input: JSON.stringify(cases), encoding: "utf8", timeout: 120_000, maxBuffer: 64 * 1024 * 1024,
  });
  expect(r.status, r.stderr).toBe(0);
  return JSON.parse(r.stdout) as Record<string, Read>;
}
const one = (body: string): Sdk => ({ "usr/lib/libProbe.tbd": body });
const v4 = (exportsBody: string, fileTargets = "[ arm64-ios ]") =>
  `--- !tapi-tbd\ntbd-version: 4\ntargets: ${fileTargets}\ninstall-name: '/usr/lib/libProbe.dylib'\n${exportsBody}...\n`;

const placement = (r: Read) => r.census.filter((l) => /placement entries, every/.test(l));
const blockLine = (r: Read) => placement(r)[1] ?? "";


const sentinelSdk = (extra = ""): Sdk => ({
  "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
    v4("exports:\n  - targets: [ arm64-ios ]\n    objc-classes: [ NSString ]\n"),
  "usr/lib/libobjc.A.tbd": v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _objc_msgSend ]\n"),
  "usr/lib/libSystem.B.tbd": v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _strlen ]\n"),
  "usr/lib/swift/libswiftCore.tbd": v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _swift_once ]\n"),
  ...(extra ? { "usr/lib/zzProbe.tbd": extra } : {}),
});
const placedA = "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _A ]\n";

/** The census scan itself, many texts in one process, answered as counts and named entries
 * only: a deeply alternating value prints a very long placement line by design, and these
 * fixtures owe its exact counts, not that line through a pipe. */
const PY_CENSUS = [
  "import importlib.util, json, sys",
  `spec = importlib.util.spec_from_file_location("symbols", ${JSON.stringify(SCRIPT)})`,
  "mod = importlib.util.module_from_spec(spec)",
  "spec.loader.exec_module(mod)",
  "out = {}",
  "for name, text in json.loads(sys.stdin.read()).items():",
  "    try:",
  "        file_entries, block = mod._placement_entries(mod._strip_stub_comments(text))",
  "        out[name] = {'ok': True, 'file': len(file_entries), 'block': len(block),",
  "                     'named': sorted({e for e in file_entries + block if len(e) <= 40})}",
  "    except SystemExit as err:",
  "        out[name] = {'ok': False, 'message': str(err.code)}",
  "print(json.dumps(out))",
].join("\n");
type Census = { ok: boolean; file?: number; block?: number; named?: string[]; message?: string };
function readCensus(cases: Record<string, string>): Record<string, Census> {
  const r = spawnSync("python3", ["-c", PY_CENSUS], {
    input: JSON.stringify(cases), encoding: "utf8", timeout: 120_000, maxBuffer: 64 * 1024 * 1024,
  });
  expect(r.status, r.stderr).toBe(0);
  return JSON.parse(r.stdout) as Record<string, Census>;
}

/** k alternating list and mapping pairs around one leaf list: 2k + 1 flow containers. */
const alternating = (k: number, key = "targets", leaf = "zzz-deep") =>
  `[ { ${key}: `.repeat(k) + `[ ${leaf} ]` + " } ]".repeat(k);



describe("a quoted scalar wrapped in block position keeps its quote", () => {
  it("executed: the exact audit family and its isolating controls", () => {
    const got = readSdks({
      a1: one(v4("undefineds:\n  - note: \"start\n      # inside end\"\n    targets: [ wrapr1 ]\n" + placedA)),
      a2: one(v4("undefineds:\n  - note: 'start\n      # inside end'\n    targets: [ wrapr2 ]\n" + placedA)),
      a3: one(v4("undefineds:\n  - note: \"start\n      more # inside end\"\n    targets: [ wrapr3 ]\n" + placedA)),
      a4: one(v4("mystery:\n  note: \"start\n    # inside end\"\n  targets: [ wrapr4 ]\n" + placedA)),
      a5: one(v4("undefineds:\n  - 'start\n    # inside'\n  - targets: [ wrapr5 ]\n" + placedA)),
      a6: one(v4("exports:\n  - targets: [ arm64-ios ]\n    note: \"start\n      # inside end\"\n    symbols: [ _placedA, _second ]\n")),
      b3: one(v4("undefineds:\n  - meta: 'aa\n      bb #cc'\n    targets: [ wrapreal1 ]\n" + placedA)),
      b4: one(v4("undefineds:\n  - meta: \"aa\n      bb #cc\"\n    targets: [ wrapreal2 ]\n" + placedA)),
      noHash: one(v4("undefineds:\n  - note: \"start\n      inside end\"\n    targets: [ ctl-nohash ]\n" + placedA)),
      oneLine: one(v4("undefineds:\n  - note: \"start # inside end\"\n    targets: [ ctl-oneline ]\n" + placedA)),
      inFlow: one(v4("undefineds:\n  - meta: [ \"start\n      # inside end\", {targets: [ ctl-flow ]} ]\n" + placedA)),
    });
    for (const [name, want] of Object.entries({
      a1: "wrapr1", a2: "wrapr2", a3: "wrapr3", a4: "wrapr4", a5: "wrapr5",
      b3: "wrapreal1", b4: "wrapreal2", noHash: "ctl-nohash", oneLine: "ctl-oneline",
      inFlow: "ctl-flow",
    })) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(blockLine(got[name]), name).toContain(`${want} x1`);
      expect(blockLine(got[name]), name).toContain("arm64-ios x1");
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
    expect(got.a6.ok, got.a6.message).toBe(true);
    expect(got.a6.tokens).toEqual(["_placedA", "_second"]);
  });

  it("executed: fresh wrapped quotes in every position, escapes, blanks, and real comments", () => {
    // Single and double quotes, a hash at the start and the middle of a continuation, an
    // escaped quote, an escaped backslash, and a doubled quote at a line end, three lines
    // and a blank line inside, in a mapping, a sequence, an unknown section, reexported
    // libraries, behind properties, inside flow, and at file level. The real comment after
    // the closing quote still cuts in every shape.
    const pairs: Array<[string, string]> = [
      ['"aa', '#bb"'], ["'aa", "#bb'"], ['"aa', 'more #bb"'], ['"aa\\"', '#bb"'],
      ["'aa''", "#bb'"], ['"aa\\\\', '#bb"'],
    ];
    const cases: Record<string, Sdk> = {};
    pairs.forEach(([a, b], i) => {
      cases[`p${i}`] = one(v4(
        `undefineds:\n  - note: ${a}\n      ${b} # targets: [ zzfake-w${i} ]\n` +
        `    targets: [ realw${i} ]\n` +
        `  - ${a}\n    ${b}\n  - archs: [ realq${i} ]\n` +
        `  - note2: &an ${a}\n\n      #mid\n      x ${b}\n    targets: [ real3${i} ]\n` +
        `mystery:\n  note: !tg ${a}\n    ${b}\n  targets: [ realu${i} ]\n` +
        `reexported-libraries:\n  - note: ${a}\n      ${b}\n    archs: [ realr${i} ]\n` + placedA));
      cases[`f${i}`] = one(v4(placedA).replace("install-name: '/usr/lib/libProbe.dylib'",
        `install-name: ${a}\n  ${b}`));
    });
    cases.more = one(v4(
      "undefineds:\n" +
      "  - \"aa\n      #bb\": 1\n    targets: [ real-keywrap ]\n" +
      "  - note:\n      \"aa\n      #bb\"\n    archs: [ real-nextline ]\n" +
      "  - meta: [ a, # 'zzfake-flowcomment\n      {targets: [ real-flowcomment ]} ]\n" +
      "  - targets: [ aaa,\nzzz: bbb, real-keyshaped ]\n" + placedA));
    cases.crlf = one(v4("undefineds:\n  - note: \"aa\n      #bb\"\n    targets: [ real-crlf ] # zzfake-crlf\n" + placedA)
      .replace(/\n/g, "\r\n"));
    cases.tabs = one(v4("undefineds:\n  - note:\t\"aa\n\t\t#bb\"\n    targets: [ real-tabs ]\n" + placedA));
    const got = readSdks(cases);
    pairs.forEach((_, i) => {
      for (const t of [`realw${i}`, `realq${i}`, `real3${i}`, `realu${i}`, `realr${i}`]) {
        expect(blockLine(got[`p${i}`]), t).toContain(`${t} x1`);
      }
      expect(got[`f${i}`].ok, `f${i}: ${got[`f${i}`].message}`).toBe(true);
      expect(got[`f${i}`].tokens, `f${i}`).toEqual(["_A"]);
    });
    for (const t of ["real-keywrap", "real-nextline", "real-flowcomment", "real-keyshaped"]) {
      expect(blockLine(got.more), t).toContain(`${t} x1`);
    }
    expect(blockLine(got.crlf)).toContain("real-crlf x1");
    expect(blockLine(got.tabs)).toContain("real-tabs x1");
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.census.join("\n"), name).not.toContain("zzfake");
      expect(r.tokens, name).toEqual(["_A"]);
    }
  });
});

describe("a block scalar body is excepted whatever its key held", () => {
  it("executed: the exact audit shapes, folded, anchored, and a later archs comment", () => {
    const got = readSdks({
      b1: one(v4("undefineds:\n  - a[b: |\n      'unclosedbody\n    targets: [ leakreal1 ] # , targets: [ leakfake1 ]\n" + placedA)),
      b2: one(v4("undefineds:\n  - a{b: |\n      \"unclosedbody\n    targets: [ leakreal2 ] # , targets: [ leakfake2 ]\n" + placedA)),
      folded: one(v4("undefineds:\n  - a[b: >\n      'unclosedbody\n    targets: [ foldreal ] # , targets: [ foldfake ]\n" + placedA)),
      anchored: one(v4("undefineds:\n  - a{b: &an |\n      \"unclosedbody\n    targets: [ anchreal ] # , targets: [ anchfake ]\n" + placedA)),
      later: one(v4("undefineds:\n  - a[b: |\n      'unclosedbody\n    targets: [ leakreal3 ]\n    archs: [ leakreal3b ] # , archs: [ leakfake3 ]\n" + placedA)),
      quotedKey: one(v4("undefineds:\n  - \"a[b\": |\n      'unclosedbody\n    targets: [ ctl-quotedkey ] # , targets: [ zzfake-qk ]\n" + placedA)),
      ordinary: one(v4("undefineds:\n  - note: |\n      [ { ? 'x # y targets: [ zzfake-body ]\n    targets: [ ctl-ordinary ]\n" + placedA)),
    });
    for (const [name, want] of Object.entries({
      b1: ["leakreal1"], b2: ["leakreal2"], folded: ["foldreal"], anchored: ["anchreal"],
      later: ["leakreal3", "leakreal3b"], quotedKey: ["ctl-quotedkey"], ordinary: ["ctl-ordinary"],
    })) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      for (const t of want) expect(blockLine(got[name]), `${name} ${t}`).toContain(`${t} x1`);
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
    for (const [name, r] of Object.entries(got)) {
      expect(r.census.join("\n"), name).not.toMatch(/leakfake|foldfake|anchfake|zzfake/);
    }
  });

  it("executed: fresh plain and quoted keys, every header and property, hostile bodies", () => {
    // Plain keys holding an opening or closing bracket or brace, a comma, a tight colon, a
    // tight hash, and a question mark in combination, quoted keys holding the same beside a
    // separated hash, properties before the key, literal and folded headers with chomping
    // and indentation in both orders and an anchor or tag in either order, bodies holding
    // unclosed single and double quotes, brackets, hashes, and fake lists, and a header
    // comment holding an unclosed quote. The real entry and its trailing comment follow.
    const keys = [
      "a[b", "a{b", "a]b", "a}b", "a,b", "a:b", "a#b", "a?b", "a[b{c", "a]b}c,d", ",a",
      "]a", "}a", "?a", "a, b", "a ?b", "a [b", "a {b", "-a[b", "a::b", "a[b]c{d}e,f:g#h?i",
      "a:#b", "&k p[q", "!t p{q", '&k "x # y["', "'x # y{'", '"x: y,z["', "'x''y #z'",
      '"x\\" #y{"', "note",
    ];
    const headers = ["|", ">", "|-", ">+", "|2", ">2-", "|-2", "|+9", ">-", "&a |", "!t >",
      "&a !t |", "!t &a >-", "!!str |", "! |", "!<tag:example.com,2026:str> |", "!<x> &a >"];
    const bodies = ["'unclosed", '"unclosed', "[ { 'x", "# targets: [ zzfake-b ]",
      "targets: [ zzfake-b", "? 'zz #qq'", "- zzfake-b", "a: 'x # y"];
    const cases: Record<string, Sdk> = {};
    keys.forEach((key, i) => {
      const head = headers[i % headers.length];
      cases[`m${i}`] = one(v4(
        `undefineds:\n  - ${key}: ${head} # 'header comment\n      ${bodies[i % bodies.length]}\n\n` +
        `      archs: [ zzfake-m${i} ]\n    targets: [ realm${i} ] # , targets: [ zzfake-t${i} ]\n` + placedA));
      const head2 = headers[(i + 5) % headers.length];
      cases[`s${i}`] = one(v4(
        `undefineds:\n  targets:\n    - ${key}: ${head2}\n        ${bodies[(i + 3) % bodies.length]}\n` +
        `        - zzfake-s${i}\n    - reals${i} # zzfake-q${i}\n` + placedA));
    });
    headers.forEach((head, i) => {
      cases[`h${i}`] = one(v4(
        `undefineds:\n  - a[b{c: ${head}\n      "unclosed [ {\n` +
        `    targets: [ realh${i} ] # , targets: [ zzfake-h${i} ]\n` + placedA));
    });
    cases.bare = one(v4(
      "undefineds:\n  - >-\n      \"unclosed zzfake-bare\n  - targets: [ real-bare ] # zzfake-bare2\n" +
      "  targets:\n    - - a[b: |\n          'unclosed zzfake-dd\n    - real-dashdash\n" + placedA));
    const got = readSdks(cases);
    keys.forEach((key, i) => {
      expect(blockLine(got[`m${i}`]), `${key} m`).toContain(`realm${i} x1`);
      expect(blockLine(got[`s${i}`]), `${key} s`).toContain(`reals${i} x1`);
    });
    headers.forEach((head, i) => {
      expect(blockLine(got[`h${i}`]), head).toContain(`realh${i} x1`);
    });
    expect(blockLine(got.bare)).toContain("real-bare x1");
    expect(blockLine(got.bare)).toContain("real-dashdash x1");
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.census.join("\n"), name).not.toContain("zzfake");
      expect(r.tokens, name).toEqual(["_A"]);
    }
  });

  it("executed: plain text, comments, and flow that stays flow open nothing", () => {
    const got = readSdks({
      plain: one(v4(
        "undefineds:\n" +
        "  - a: don't can't # targets: [ zzfake-p1 ]\n    targets: [ real-p1 ]\n" +
        "  - b: aa \"bb #cc targets: [ zzfake-p2 ]\n    archs: [ real-p2 ]\n" +
        "  - c: a[b{c\n    x: |\n      'unclosed\n    targets: [ real-p3 ] # , targets: [ zzfake-p3 ]\n" +
        "  - d: words [ targets: [ zzfake-p4 ]\n    archs: [ real-p4 ]\n" +
        "  - e: *alias # 'zzfake-p5\n    targets: [ real-p5 ]\n" +
        "  - f: x # \"unclosed zzfake-p6\n    archs: [ real-p6 ] # , archs: [ zzfake-p6b ]\n" + placedA)),
      flow: one(v4(
        "undefineds:\n" +
        "  - a: {?'k{ #h': 1, targets: [ real-tight ]}\n" +
        "  - b:\n      {?'k #h': 1, archs: [ real-nextflow ]}\n" +
        "  - targets:[ 'a #b', real-tightlist ]\n" +
        "  - c: &an [ {targets: [ real-anchoredflow ]} ]\n" +
        "  - d: !<tag:example.com,2026:str> [ {archs: [ real-verbatim ]} ]\n" +
        "  - e: [ - ?'k #h': 1, {targets: [ real-dashflow ]} ]\n" + placedA)),
    });
    for (const t of ["real-p1", "real-p2", "real-p3", "real-p4", "real-p5", "real-p6"]) {
      expect(blockLine(got.plain), t).toContain(`${t} x1`);
    }
    for (const t of ["real-tight", "real-nextflow", "real-tightlist", "real-anchoredflow",
      "real-verbatim", "real-dashflow"]) {
      expect(blockLine(got.flow), t).toContain(`${t} x1`);
    }
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.census.join("\n"), name).not.toContain("zzfake");
      expect(r.tokens, name).toEqual(["_A"]);
    }
  });
});

describe("a malformed stretch gives its following structure back", () => {
  it("executed: unclosed quotes and containers, sections, documents, and stubs", () => {
    const openers = ["[ 'aa", '[ "aa', "[ aa", "{a: 'aa", "'aa", '"aa', "[ [ [ 'aa",
      "{?'a #b': [ 'x", "{a: [ b"];
    const cases: Record<string, Sdk> = {};
    openers.forEach((opener, i) => {
      cases[`s${i}`] = one(v4(
        `undefineds:\n  - meta: ${opener}\n      bb #cc\nexports:\n` +
        `  - targets: [ arm64-ios ] # , targets: [ zzfake-s${i} ]\n    symbols: [ _A ]\n`));
      cases[`m${i}`] = one(v4(
        `undefineds:\n  - meta: ${opener}\nmystery:\n  - a[b: |\n      'unclosed\n` +
        `    targets: [ realm${i} ] # , targets: [ zzfake-m${i} ]\n` + placedA));
      cases[`d${i}`] = { "usr/lib/libProbe.tbd":
        `--- !tapi-tbd\ntbd-version: 4\nundefineds:\n  - meta: ${opener}\n...\n` +
        `--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\nexports:\n` +
        `  - targets: [ arm64-ios ] # , targets: [ zzfake-d${i} ]\n    symbols: [ _A ]\n...\n` };
    });
    cases.audit = one(v4(
      "undefineds:\n  - meta: [ 'aa\nexports:\n" +
      "  - targets: [ ucreal ] # , targets: [ ucfake ]\n    symbols: [ _A ]\n"));
    cases.sequence = one(v4(
      "undefineds:\n  - targets:\n      - [ 'aa\n    archs: [ real-seqmal ] # , targets: [ zzfake-seqmal ]\n" + placedA));
    cases.acrossStubs = {
      "usr/lib/a.tbd": v4("undefineds:\n  - meta: [ 'aa #bb\n"),
      "usr/lib/b.tbd": v4("exports:\n  - targets: [ arm64-ios ] # , targets: [ zzfake-cross ]\n    symbols: [ _A ]\n"),
    };
    cases.closedKeeps = one(v4(
      "undefineds:\n  - targets: [ aaa,\nzzz: bbb, real-kept ] # zzfake-kept\n" + placedA));
    const got = readSdks(cases);
    openers.forEach((opener, i) => {
      for (const name of [`s${i}`, `d${i}`]) {
        expect(got[name].ok, `${opener} ${name}: ${got[name].message}`).toBe(true);
        expect(got[name].tokens, `${opener} ${name}`).toEqual(["_A"]);
      }
      expect(blockLine(got[`m${i}`]), opener).toContain(`realm${i} x1`);
    });
    expect(blockLine(got.audit)).toContain("ucreal x1");
    expect(got.audit.census.join("\n")).not.toContain("ucfake");
    expect(blockLine(got.sequence)).toContain("real-seqmal x1");
    expect(blockLine(got.closedKeeps)).toContain("real-kept x1");
    expect(blockLine(got.closedKeeps)).toContain("'zzz: bbb' x1");
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.census.join("\n"), name).not.toContain("zzfake");
    }
    expect(got.acrossStubs.tokens).toEqual(["_A"]);
  });
});

describe("the preserved depth, regression, and gate families", () => {
  it("executed: depth under, at, and past 4096, tight quoted keys included, rollback exact", () => {
    const got = readCensus({
      under: `undefineds:\n  - targets: ${alternating(500)}\n` + placedA,
      atLimit: `undefineds:\n  - meta: { targets: ${alternating(2047)} }\n` + placedA,
      atLimitImplicit: "undefineds:\n  - meta: " + "[ archs: ".repeat(4095) + "[ zzz-imp ]" + "]".repeat(4095) + "\n" + placedA,
      tightDeep: "undefineds:\n  - meta: " + "[ {?targets: ".repeat(300) + "[ zzz-tightdeep ]" + "} ]".repeat(300) + "\n" + placedA,
      quotedDeep: "undefineds:\n  - meta: " + "[ {?'k{ #x': 1, targets: ".repeat(300) + "[ zzz-qdeep ]" + "} ]".repeat(300) + "\n" + placedA,
      past: `undefineds:\n  - targets: ${alternating(2048, "targets", "zzz-over")}\n`,
      unclosedAt: "undefineds:\n  - meta: " + "[ { targets: ".repeat(2048) + "\n" + placedA,
      unclosedPast: "undefineds:\n  - meta: " + "[ { targets: ".repeat(2049) + "\n",
      mismatched: "undefineds: [ { targets: [ zzz-mismatch } ] ]\n" + placedA,
      flat: "undefineds:\n  - targets: [ " +
        Array.from({ length: 271 }, (_, i) => `flat${i}`).join(", ") + " ]\n" + placedA,
    });
    for (const [name, leaf, count] of [
      ["under", "zzz-deep", 502], ["atLimit", "zzz-deep", 2049],
      ["atLimitImplicit", "zzz-imp", 4096], ["flat", "flat270", 272],
    ] as const) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].named, name).toContain(leaf);
      expect(got[name].named, name).toContain("arm64-ios");
      expect(got[name].block, name).toBe(count);
    }
    expect(got.tightDeep.named).toContain("zzz-tightdeep");
    expect(got.quotedDeep.ok, got.quotedDeep.message).toBe(true);
    expect(got.quotedDeep.named).toContain("zzz-qdeep");
    expect(got.unclosedAt.named).toContain("arm64-ios");
    expect(got.mismatched.named).toContain("zzz-mismatch");
    for (const name of ["past", "unclosedPast"]) {
      expect(got[name].ok, name).toBe(false);
      expect(got[name].message, name).toContain("FAIL CLOSED");
      expect(got[name].message, name).toContain("more than 4096 levels deep");
      expect(got[name].message, name).not.toContain("RecursionError");
    }
    const whole: Sdk = { "usr/lib/a.tbd": v4(placedA) };
    const sdks = readSdks({
      whole,
      past: { ...whole, "usr/lib/b.tbd":
        v4(`undefineds:\n  - targets: ${alternating(2048, "targets", "zzz-over")}\n`) },
    });
    const owed = sdks.whole.census.slice(1, -1)
      .map((l) => l.replace("exported symbols loaded:", "exported symbols loaded before the stop:"));
    expect(sdks.past.ok).toBe(false);
    expect(sdks.past.census[0]).toContain("SDK stub census, partial:");
    expect(sdks.past.census.slice(1)).toEqual(owed);
    expect(sdks.past.census.join("\n")).not.toContain("zzz-over");
    expect(sdks.past.message).not.toContain("RecursionError");
  });

  it("executed: block scalars, fake lists, placement semantics, and refusals preserved", () => {
    const got = readSdks({
      blockKey: one(v4(
        "undefineds:\n  targets:\n    - \"a,b\": &x |\n        targets: [ zzfake-bk ]\n" +
        "    - real-bk\n" + placedA)),
      tightKeys: one(v4(
        "undefineds:\n  - meta: {?'zz #qq': 1, targets: [ realhashB ]}\n" +
        "  - meta2: {?'zz{qq': 1, targets: [ r1B ]}\n    archs: [ r2B ]\n" +
        "  - meta3: {a?targets: [ zzfake-j ], foo-targets: [ zzfake-j2 ], targets: [ real-joined ]}\n" + placedA)),
      semantics: one(v4(
        "exports:\n  - targets: [ arm64-ios27.2 ]\n    symbols: [ _A ]\n" +
        "  - targets: [ arm64-ios-simulator ]\n    symbols: [ _sim ]\n" +
        "  - archs: [ x86_64 ]\n    symbols: [ _x ]\n" +
        "undefineds:\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n")),
      flowExports: one(v4("exports: [ { targets: [ arm64-ios ], symbols: [ _P ] } ]\n")),
      json: one("{ \"tbd-version\": 5 }\n"),
      version5: one("--- !tapi-tbd\ntbd-version: 5\ntargets: [ arm64-ios ]\n...\n"),
      unclosed: one(v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _A\n")),
    });
    expect(blockLine(got.blockKey)).toContain("real-bk x1");
    for (const t of ["realhashB", "r1B", "r2B", "real-joined"]) {
      expect(blockLine(got.tightKeys), t).toContain(`${t} x1`);
    }
    expect(got.semantics.tokens).toEqual(["_A"]);
    expect(got.flowExports.tokens).toEqual([]);
    for (const name of ["blockKey", "tightKeys"]) {
      expect(got[name].census.join("\n"), name).not.toContain("zzfake");
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
    for (const name of ["json", "version5", "unclosed"]) {
      expect(got[name].ok, name).toBe(false);
      expect(got[name].message, name).toContain("FAIL CLOSED");
    }
  });

  it("executed: one CLEAR control, the sentinel failures, and every missing symbol named", () => {
    const probe = v4(
      "undefineds:\n  - note: \"aa\n      #bb\"\n    targets: [ zzz-wrapped ] # zzfake-gate1\n" +
      "  - a[b{c: |\n      'unclosed zzfake-gate2\n    archs: [ zzz-scalar ] # , archs: [ zzfake-gate3 ]\n" +
      "  - meta: {?'zz{ #qq': 1, targets: [ zzz-tight ]}\n");
    inTemp((dir) => {
      const r = runCheck(dir, sentinelSdk(probe), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("zzz-wrapped x1");
      expect(r.report).toContain("zzz-scalar x1");
      expect(r.report).toContain("zzz-tight x1");
      expect(r.report).not.toContain("zzfake");
      expect(r.report.indexOf("SDK stub census")).toBeLessThan(r.report.indexOf("RESULT: CLEAR."));
      expect(r.report.match(/RESULT: CLEAR\./g)).toHaveLength(1);
    });
    const failures: Sdk[] = [
      {},
      one(v4("exports: [ { targets: [ zzz-expflow ], symbols: [ _strlen ] } ]\n")),
      one(v4("exports:\n  - targets: [ arm64-ios-simulator ]\n    symbols: [ _strlen ]\n")),
      (() => { const sdk = sentinelSdk(probe);
        sdk["usr/lib/libSystem.B.tbd"] = v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _other ]\n");
        return sdk; })(),
    ];
    for (const sdk of failures) {
      inTemp((dir) => {
        const r = runCheck(dir, sdk, {
          LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
        });
        expect(r.status, r.text).toBe(1);
        expect(r.report).toContain("SDK stub census");
        expect(r.report).toContain("SDK parser failure");
        expect(r.report).not.toContain("UNRESOLVED (");
        expect(r.report).not.toContain("RESULT: CLEAR");
      });
    }
    inTemp((dir) => {
      const r = runCheck(dir, sentinelSdk(probe), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS,
          ["_fooMissing", "Foo"], ["_systemMissing", "libSystem"],
          ["_flatMissing", "flat namespace"], ["_dynMissing", "dynamically looked up"]) },
        Foo: { defined: def("_fooFunc", "_systemMissing"), undefined: und(["_strlen", "libSystem"]) },
      });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("UNRESOLVED (4)");
      for (const s of ["_fooMissing", "_systemMissing", "_flatMissing", "_dynMissing"]) {
        expect(r.report, s).toContain(s);
      }
      expect(r.report).not.toContain("RESULT: CLEAR");
    });
  });
});
