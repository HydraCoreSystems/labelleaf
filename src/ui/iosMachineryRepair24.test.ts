import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR24. One repair23 audit blocked on one diagnostic census family and
// neither found a false CLEAR: a quoted key tight against a flow complex key mark was quoted
// for the census state machine and for no other reader, so a separated hash inside it cut the
// line as a comment and an opening brace inside it made a closed value swallow the real list
// after it. This repair decides quote context in one structural flow context for every reader
// of the same flow text. Fresh spellings stand beside the exact audit shapes so a memorized
// string fix cannot pass. Machinery only, synthetic fixtures only: no runner, real SDK, real
// IPA, archive, or upload is proved here.
const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair24-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair24-sdk-')",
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


describe("a quoted key tight against a flow complex key mark is quoted for every reader", () => {
  it("executed: the exact audit family and its isolating controls", () => {
    const got = readSdks({
      single: one(v4("undefineds:\n  - meta: {?'zz #qq': 1, targets: [ realhashB ]}\n" + placedA)),
      double: one(v4('undefineds:\n  - meta: {?"zz #qq": 1, targets: [ realhashB2 ]}\n' + placedA)),
      brace: one(v4("undefineds:\n  - meta: {?'zz{qq': 1, targets: [ r1B ]}\n    archs: [ r2B ]\n" + placedA)),
      list: one(v4("undefineds:\n  - meta: [ ?'zz #qq': 1, {targets: [ rB ]} ]\n" + placedA)),
      spaced: one(v4("undefineds:\n  - meta: {? 'zz #qq': 1, targets: [ live-spaced ]}\n" + placedA)),
      noMark: one(v4("undefineds:\n  - meta: {'zz #qq': 1, targets: [ live-nomark ]}\n" + placedA)),
      noHash: one(v4("undefineds:\n  - meta: {?'zzqq': 1, targets: [ live-nohash ]}\n" + placedA)),
      spacedBrace: one(v4("undefineds:\n  - meta: {? 'zz{qq': 1, targets: [ live-b1 ]}\n    archs: [ live-b2 ]\n" + placedA)),
    });
    for (const [name, want] of Object.entries({
      single: ["realhashB"], double: ["realhashB2"], brace: ["r1B", "r2B"], list: ["rB"],
      spaced: ["live-spaced"], noMark: ["live-nomark"], noHash: ["live-nohash"],
      spacedBrace: ["live-b1", "live-b2"],
    })) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      for (const t of want) expect(blockLine(got[name]), `${name} ${t}`).toContain(`${t} x1`);
      expect(blockLine(got[name]), name).toContain("arm64-ios x1");
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
  });

  it("executed: fresh tight quoted keys holding every flow character, mapping and list", () => {
    // Single and double quoted keys holding a separated hash, each brace, each bracket, a
    // comma, a colon with separation, a doubled or escaped quote beside a hash, an escaped
    // backslash, and every one of them together, each in a flow mapping with a real list
    // inside it and a real list after it, and in a flow list beside a real mapping.
    const keys = [
      "'k #h'", "'k{h'", "'k}h'", "'k[h'", "'k]h'", "'k,h'", "'k: h'", "'k'' #h'",
      "'k #h { [ , : } ]'", "'targets #x'", "'?k #h'",
      '"k #h"', '"k{h"', '"k}h"', '"k[h"', '"k]h"', '"k,h"', '"k: h"', '"k\\" #h"',
      '"k\\\\ #h"', '"k #h { [ , : } ]"', '"archs, #x"',
    ];
    const cases: Record<string, Sdk> = {};
    keys.forEach((key, i) => {
      cases[`m${i}`] = one(v4(
        `undefineds:\n  - meta: {a: 0,?${key}: 1, targets: [ realm${i} ], y: 2}\n` +
        `    archs: [ afterm${i} ]\n` + placedA));
      cases[`l${i}`] = one(v4(
        `undefineds:\n  - meta: [ 0, ?${key}: 1, {archs: [ reall${i} ]}, 2 ]\n` +
        `    targets: [ afterl${i} ]\n` + placedA));
    });
    const got = readSdks(cases);
    keys.forEach((key, i) => {
      for (const [name, want] of [[`m${i}`, [`realm${i}`, `afterm${i}`]],
        [`l${i}`, [`reall${i}`, `afterl${i}`]]] as const) {
        expect(got[name].ok, `${key} ${name}: ${got[name].message}`).toBe(true);
        for (const t of want) expect(blockLine(got[name]), `${key} ${t}`).toContain(`${t} x1`);
        expect(got[name].tokens, `${key} ${name}`).toEqual(["_A"]);
      }
    });
  });

  it("executed: positions, properties, nesting, wrapped lines, and the gate list readers", () => {
    const got = readSdks({
      positions: one(v4(
        "undefineds:\n" +
        "  - a: {x: 1,?'p #a': 2, targets: [ pos-comma ], y: 3}\n" +
        "  - b: [ [ {?'p{b': 1, archs: [ pos-nestlist ]} ] ]\n" +
        "  - c: {o: {?'p #c': 1, targets: [ pos-nestmap ]}}\n" +
        "  - d: {&an ?'p #d': 1, targets: [ pos-anchor ]}\n" +
        "  - e: {!tg ?'p{e': 1, targets: [ pos-tag ]}\n" +
        "  - f: {!<tag:example.com,2026:str> ?'p #f': 1, targets: [ pos-verbatim ]}\n" +
        "  - g: {?&an 'p #g': 1, targets: [ pos-propafter ]}\n" +
        "  - h: {?!tg 'p{h': 1, archs: [ pos-tagafter ]}\n" +
        "  - i: [ - ?'p #i': 1, {targets: [ pos-dash ]} ]\n" +
        "  - j: {a: ?'p #j': 1, targets: [ pos-colon ]}\n" +
        "  - k: {?'targets': [ pos-tight ], ?\"archs\": [ pos-tight2 ]}\n" +
        "  - l: {?\t'p #l'\t: 1, targets: [ pos-tabs ]}\n" +
        "  - m: {?'p #m': 1, targets: [ pos-dup ], archs: [ pos-dup ]}\n" + placedA)),
      wrapped: one(v4(
        "undefineds:\n  - a: {\n      ?'w #a': 1,\n      targets: [ wrap-a ]}\n" +
        "    archs: [ wrap-a2 ]\n" +
        "  - b: {x: 1,\n      ?'w{b': 2, targets: [ wrap-b ]}\n" +
        "  - c: {?'w\n      #c': 1, targets: [ wrap-c ]}\n" +
        "  - d: {?\n      'w #d': 1, targets: [ wrap-d ]}\n" +
        "  - e: {?'w #e'\n      : 1, archs: [ wrap-e ]}\n" +
        "  - f: [\n      ?'w #f': 1, {targets: [ wrap-f ]} ]\n" + placedA)),
      exportsOther: one(v4(
        "exports:\n  - targets: [ arm64-ios ]\n    meta: {?'x{ #y': 1}\n    symbols: [ _A ]\n")),
      symbolsList: one(v4(
        "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ ?'x, #y': 1, _A ]\n")),
      targetsList: one(v4(
        "undefineds:\n  - targets: [ ?'x, #y': 1, list-real ]\n" + placedA)),
      fileList: one(v4(placedA, "[ ?'x, #y': 1, arm64-ios ]")),
      following: one(v4(
        "undefineds:\n  - meta: {?'x{ #y': 1, targets: [ fol-one ]}\n" +
        "reexported-libraries:\n  - archs: [ fol-two ]\n" + placedA)),
    });
    for (const t of ["pos-comma", "pos-nestlist", "pos-nestmap", "pos-anchor", "pos-tag",
      "pos-verbatim", "pos-propafter", "pos-tagafter", "pos-dash", "pos-colon", "pos-tight",
      "pos-tight2", "pos-tabs"]) {
      expect(blockLine(got.positions), t).toContain(`${t} x1`);
    }
    expect(blockLine(got.positions)).toContain("pos-dup x2");
    for (const t of ["wrap-a", "wrap-a2", "wrap-b", "wrap-c", "wrap-d", "wrap-e", "wrap-f"]) {
      expect(blockLine(got.wrapped), t).toContain(`${t} x1`);
    }
    expect(got.exportsOther.tokens).toEqual(["_A"]);
    expect(got.symbolsList.tokens).toContain("_A");
    expect(blockLine(got.targetsList)).toContain("list-real x1");
    expect(placement(got.fileList)[0]).toContain("arm64-ios x1");
    expect(blockLine(got.following)).toContain("fol-one x1");
    expect(blockLine(got.following)).toContain("fol-two x1");
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
    }
    for (const name of ["positions", "wrapped", "targetsList", "fileList", "following"]) {
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
  });

  it("executed: a question mark that is no mark opens no quote and invents nothing", () => {
    const cases: Record<string, Sdk> = {};
    // The mark spellings themselves, each beside a real entry that still counts exact.
    const noMark = [
      "{a?targets: [ zzfake-n0 ], targets: [ real-n0 ]}",
      "{a ?targets: [ zzfake-n1 ], archs: [ real-n1 ]}",
      "{??targets: [ zzfake-n2 ], targets: [ real-n2 ]}",
      "{? ?targets: [ zzfake-n3 ], targets: [ real-n3 ]}",
      "{? ? 'targets': [ zzfake-n4 ], targets: [ real-n4 ]}",
      "[ -targets: [ zzfake-n5 ], {targets: [ real-n5 ]} ]",
      "{?'targets-x': [ zzfake-n6 ], targets: [ real-n6 ]}",
      "{foo-targets: [ zzfake-n7 ], foo:targets: [ zzfake-n7b ], targets: [ real-n7 ]}",
      "{note: \"?'zz #qq' targets: [ zzfake-n8 ]\", targets: [ real-n8 ]}",
      "{note: '?' , targets: [ real-n9 ]}",
    ];
    noMark.forEach((expr, i) => {
      cases[`n${i}`] = one(v4(`undefineds:\n  - meta: ${expr}\n` + placedA));
    });
    // A separated hash after such a question mark is a comment, so the list it would have
    // kept inside a quote counts nothing, and the following section still reads.
    const hash = [
      "{a?'zz #qq': 1, targets: [ zzfake-h0 ]}",
      "{a ?'zz #qq': 1, targets: [ zzfake-h1 ]}",
      "{??'zz #qq': 1, targets: [ zzfake-h2 ]}",
      "{? ?'zz #qq': 1, targets: [ zzfake-h3 ]}",
      "{a?b'zz #qq': 1, targets: [ zzfake-h4 ]}",
      "{&an?'zz #qq': 1, targets: [ zzfake-h5 ]}",
      "words ?'zz #qq' targets: [ zzfake-h6 ]",
    ];
    hash.forEach((expr, i) => {
      cases[`h${i}`] = one(v4(`undefineds:\n  - meta: ${expr}\n` + placedA));
    });
    cases.scalar = one(v4(
      "undefineds:\n  - note: |\n      {?'zz #qq': 1, targets: [ zzfake-scalar ]}\n" +
      "      'unclosed { ?'zz #qq'\n    targets: [ real-scalar ]\n" +
      "  - folded: >\n      {?'zz #qq': targets: [ zzfake-folded ]}\n" +
      "    archs: [ real-folded ]\n" +
      "  - meta: {x: 1} # {?'zz #qq': targets: [ zzfake-comment ]}\n" +
      "    targets: [ real-comment ]\n" + placedA));
    cases.plain = one(v4(
      "undefineds:\n  - note: don't ?'zz #qq' targets: [ zzfake-plain ]\n" +
      "    targets: [ real-plain ]\n" + placedA));
    const got = readSdks(cases);
    noMark.forEach((expr, i) => {
      expect(got[`n${i}`].ok, `${expr}: ${got[`n${i}`].message}`).toBe(true);
      expect(blockLine(got[`n${i}`]), expr).toContain(`real-n${i} x1`);
    });
    hash.forEach((expr, i) => {
      expect(got[`h${i}`].ok, `${expr}: ${got[`h${i}`].message}`).toBe(true);
      expect(blockLine(got[`h${i}`]), expr).toContain("arm64-ios x1");
    });
    for (const t of ["real-scalar", "real-folded", "real-comment"]) {
      expect(blockLine(got.scalar), t).toContain(`${t} x1`);
    }
    expect(blockLine(got.plain)).toContain("real-plain x1");
    for (const [name, r] of Object.entries(got)) {
      expect(r.census.join("\n"), name).not.toContain("zzfake");
      expect(r.tokens, name).toEqual(["_A"]);
    }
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
        Array.from({ length: 263 }, (_, i) => `flat${i}`).join(", ") + " ]\n" + placedA,
    });
    for (const [name, leaf, count] of [
      ["under", "zzz-deep", 502], ["atLimit", "zzz-deep", 2049],
      ["atLimitImplicit", "zzz-imp", 4096], ["flat", "flat262", 264],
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
      fakeLists: one(v4(
        "undefineds:\n  - a: {note: 'targets: [ zzfake-q ]', targets: [ real-q ]}\n" +
        "  - note: |\n      targets: [ zzfake-b ]\n    archs: [ real-b ]\n" +
        "  - folded: >\n      archs: [ zzfake-f ]\n    targets: [ real-f ]\n" +
        "  - plain: words targets: [ zzfake-p ]\n" + placedA)),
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
    for (const t of ["real-q", "real-b", "real-f"]) {
      expect(blockLine(got.fakeLists), t).toContain(`${t} x1`);
    }
    expect(got.semantics.tokens).toEqual(["_A"]);
    expect(got.flowExports.tokens).toEqual([]);
    for (const name of ["blockKey", "fakeLists"]) {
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
      "undefineds:\n  - meta: {?'zz{ #qq': 1, targets: [ zzz-beside ]}\n" +
      "    archs: [ zzz-after ]\n" +
      "  targets:\n    - \"a,b\": |\n        targets: [ zzfake-gate ]\n    - zzz-gate\n");
    inTemp((dir) => {
      const r = runCheck(dir, sentinelSdk(probe), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("zzz-beside x1");
      expect(r.report).toContain("zzz-after x1");
      expect(r.report).toContain("zzz-gate x1");
      expect(r.report).not.toContain("zzfake-gate");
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
