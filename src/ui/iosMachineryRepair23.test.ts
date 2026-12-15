import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR23. One repair22 audit blocked on two census families and neither
// found a false CLEAR: a block scalar under a key holding a comma or bracket invented its
// scalar body, because a character blacklist rejected the mapping colon with no quote
// awareness, and a tight explicit flow key mark dropped its real placement list, because a
// dash and a complex key mark shared one separation rule. This repair decides the context
// first and gives the two flow indicators their own rules. Fresh spellings stand beside the
// exact audit shapes so a memorized string fix cannot pass. Machinery only, synthetic
// fixtures only: no runner, real SDK, real IPA, archive, or upload is proved here.

const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair23-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair23-sdk-')",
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


describe("a block scalar under a key holding a comma or bracket invents nothing", () => {
  it("executed: the audit sequence shape exact, anchored and unanchored, and its mapping variants", () => {
    const got = readSdks({
      audit: one(v4(
        "undefineds:\n  targets:\n    - \"a,b\": &x |\n        targets: [ fakecomma3 ]\n" +
        "    - realbs12\n" + placedA)),
      unanchored: one(v4(
        "undefineds:\n  targets:\n    - \"a,b\": |\n        targets: [ zzfake-u ]\n" +
        "        - zzfake-u2\n    - real-u\n" + placedA)),
      mappingQuoted: one(v4(
        "undefineds:\n  - targets:\n      \"a,b\": |\n        archs: [ zzfake-m ]\n" +
        "        - zzfake-m2\n      archs: [ real-m ]\n" + placedA)),
      mappingPlain: one(v4(
        "undefineds:\n  - targets:\n      a,b: >-\n        archs: [ zzfake-p ]\n" +
        "        - zzfake-p2\n      archs: [ real-p ]\n" + placedA)),
      mappingBracket: one(v4(
        "undefineds:\n  - targets:\n      \"a[b\": |\n        archs: [ zzfake-b ]\n" +
        "        - zzfake-b2\n      archs: [ real-b ]\n" + placedA)),
    });
    for (const [name, real] of Object.entries({
      audit: "realbs12 x1", unanchored: "real-u x1", mappingQuoted: "real-m x1",
      mappingPlain: "real-p x1", mappingBracket: "real-b x1",
    })) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(blockLine(got[name]), name).toContain(real);
      expect(blockLine(got[name]), name).toContain("arm64-ios x1");
      expect(got[name].census.join("\n"), name).not.toMatch(/fakecomma|zzfake/);
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
  });

  it("executed: fresh quoted and plain keys, every property and header, sequence and mapping", () => {
    // Double and single quoted keys holding a comma, each bracket, each brace, a colon, and
    // a hash, an escaped double quote and a doubled single quote, fresh plain keys holding a
    // comma, an interior bracket or brace, and a tight colon inside the token, keys holding
    // a placement word beside a comma, properties before the key, and the simple controls.
    const keys = [
      '"x,y"', '"x[y"', '"x]y"', '"x{y"', '"x}y"', '"x: y"', '"x # y"',
      "'x,y'", "'x[y'", "'x]y'", "'x{y'", "'x}y'", "'x: y'", "'x # y'",
      '"x\\",y"', "'x''y,z'", "p,q", "p[q", "p]q", "p{q", "p}q", "p:q,r",
      "targets,foo", '"targets,foo"', "'archs[x'", "note", "a.b", '"a b"', '"a:b"',
      '&k "x: y,z"', "!t p,q", '&k !t "x[y"', "x, y", "-p,q", "archs,bar",
    ];
    const properties = ["", "&a ", "!t ", "&a !t ", "!t &a ", "!!str ", "! ",
      "!<tag:example.com,2026:str> ", "!<x> &a "];
    const headers = ["|", ">", "|-", ">+", "|2", ">2-", "|-2", "|+9", ">-"];
    const cases: Record<string, Sdk> = {};
    keys.forEach((key, i) => {
      const head = properties[i % properties.length] + headers[i % headers.length];
      cases[`map${i}`] = one(v4(
        `undefineds:\n  - targets:\n      ${key}: ${head}\n` +
        `        archs: [ zzfake-map${i} ]\n        - zzfake-mapb${i}\n` +
        `      archs: [ real-map${i} ]\n` + placedA));
      const head2 = properties[(i + 3) % properties.length] + headers[(i + 4) % headers.length];
      cases[`seq${i}`] = one(v4(
        `undefineds:\n  targets:\n    - ${key}: ${head2}\n` +
        `        targets: [ zzfake-seq${i} ]\n        - zzfake-seqb${i}\n` +
        `    - real-seq${i}\n` + placedA));
    });
    const got = readSdks(cases);
    keys.forEach((key, i) => {
      for (const [name, real] of [[`map${i}`, `real-map${i} x1`], [`seq${i}`, `real-seq${i} x1`]] as const) {
        expect(got[name].ok, `${name} ${key}: ${got[name].message}`).toBe(true);
        expect(blockLine(got[name]), `${name} ${key}`).toContain(real);
        expect(blockLine(got[name]), `${name} ${key}`).toContain("arm64-ios x1");
        expect(got[name].census.join("\n"), `${name} ${key}`).not.toContain("zzfake");
        expect(got[name].tokens, `${name} ${key}`).toEqual(["_A"]);
      }
    });
  });

  it("executed: rest lines, repeated dashes, bodies, real structure after, and flow stays flow", () => {
    const got = readSdks({
      rest: one(v4(
        "undefineds:\n  - targets:\n    - note: x\n      \"a,b\": &a |\n" +
        "        - targets: [ zzfake-rest ]\n        key: [ zzfake-rest2 ]\n" +
        "      archs: [ real-rest ]\n    - real-item\n" + placedA)),
      repeated: one(v4(
        "undefineds:\n  targets:\n    - - \"a,b\": !t >-\n          targets: [ zzfake-rep ]\n" +
        "          - zzfake-rep2\n    - real-rep\n" + placedA)),
      bodyShapes: one(v4(
        "undefineds:\n  targets:\n    - p,q: |\n        targets: [ zzfake-body\n" +
        "        \"unclosed\n\n        # archs: [ zzfake-body2 ]\n        - zzfake-body3\n" +
        "        ?targets: [ zzfake-body4 ]\n    - real-body\n" + placedA)),
      realListAfter: one(v4(
        "undefineds:\n  - \"a,b\": |\n      targets: [ zzfake-rl ]\n" +
        "    targets: [ real-rl ]\n" + placedA)),
      scalarValue: one(v4(
        "undefineds:\n  - targets: &a |\n      archs: [ zzfake-ts ]\n      - zzfake-ts2\n" +
        "    archs: [ real-ts ]\n  - archs: !t >\n      targets: [ zzfake-ts3 ]\n" +
        "    targets: [ real-ts2 ]\n" + placedA)),
      propertiesReal: one(v4(
        "undefineds:\n  targets:\n    - &r [ real-anchored ]\n    - !t [ real-tagged ]\n" +
        "    - \"a,b\": |\n        targets: [ zzfake-pr ]\n    - real-pr\n" +
        "  - meta: &a [ {targets: [ real-pf ]} ]\n  - &k targets: [ real-pk ]\n" + placedA)),
      flowStays: one(v4(
        "undefineds:\n  - meta: [a, {targets: [ real-flow1 ]}]\n" +
        "  - meta2: {a: b, archs: [ real-flow2 ], c: [x, y]}\n" +
        "  targets:\n    - [a, {targets: [ real-flow3 ]}]\n" +
        "    - {note: x, archs: [ real-flow4 ]}\n    - real-flow5\n" + placedA)),
      keyColumn: one(v4(
        "undefineds:\n  targets:\n  - \"a,b\": |\n      targets: [ zzfake-kc ]\n" +
        "  - real-kc\n" + placedA)),
      tabs: one(v4(
        "undefineds:\n  targets:\n    -\t\"a,b\":\t|\n        targets: [ zzfake-tab ]\n" +
        "    - real-tab\n" + placedA)),
      quotedScalar: one(v4(
        "undefineds:\n  targets:\n    - \"a: |\"\n    - real-qs\n" + placedA)),
    });
    for (const [name, reals] of Object.entries({
      rest: ["real-rest x1", "real-item x1"], repeated: ["real-rep x1"],
      bodyShapes: ["real-body x1"], realListAfter: ["real-rl x1"],
      scalarValue: ["real-ts x1", "real-ts2 x1"],
      propertiesReal: ["real-anchored x1", "real-tagged x1", "real-pr x1", "real-pf x1", "real-pk x1"],
      flowStays: ["real-flow1 x1", "real-flow2 x1", "real-flow3 x1", "real-flow4 x1", "real-flow5 x1"],
      keyColumn: ["real-kc x1"], tabs: ["real-tab x1"], quotedScalar: ["real-qs x1"],
    })) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      for (const real of reals) expect(blockLine(got[name]), `${name} ${real}`).toContain(real);
      expect(got[name].census.join("\n"), name).not.toContain("zzfake");
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
  });
});

describe("a tight explicit flow key mark reads its placement list", () => {
  it("executed: the audit shapes exact and fresh tight positions with exact counts", () => {
    const got = readSdks({
      audit: one(v4("undefineds:\n  - meta: {?targets: [ tight1 ]}\n" + placedA)),
      freshAudit: one(v4(
        "undefineds:\n  - a: [ ?targets: [ tight2 ] ]\n" +
        "  - b: { a: 1,?archs: [ tight3 ] }\n  - c: {?'targets': [ tight4 ]}\n" + placedA)),
      positions: one(v4(
        "undefineds:\n" +
        "  - a: {?archs: [ tp-map ]}\n  - b: [?targets: [ tp-list ]]\n" +
        "  - c: {x: 1,?targets: [ tp-comma ], y: 2}\n" +
        "  - d: {?\"archs\": [ tp-dq ]}\n  - e: [ [ {?archs: [ tp-nestlist ]} ] ]\n" +
        "  - f: {o: {?targets: [ tp-nestmap ]}}\n  - g: [ - ?targets: [ tp-dash ] ]\n" +
        "  - h: {? &a targets: [ tp-anchor ]}\n  - i: {?!t archs: &l [ tp-tag ]}\n" +
        "  - j: {?&a targets: !l [ tp-props ]}\n" +
        "  - k: {?targets: [ tp-dup, tp-dup ],?archs: [ tp-dup ]}\n" +
        "  - l: {?targets: [ ],?archs: [ tp-empty ]}\n" +
        "  - m: {targets: [ {?archs: [ tp-mixed ]}, tp-mixed2 ]}\n" +
        "  - n: {?targets\n    : [ tp-nextcolon ]}\n" + placedA)),
      spaced: one(v4(
        "undefineds:\n  - a: { ? targets : [ sp-one ] }\n" +
        "  - b: { ?\tarchs\t:\t[ sp-tabs ] }\n" +
        "  - c: { ?\n      targets\n      :\n      [ sp-breaks ] }\n" +
        "  - d: { ? targets\n    : [ sp-nextline ] }\n" +
        "  - e: [ ? 'archs' : [ sp-list ] ]\n  - f: [ - ? targets : [ sp-dash ] ]\n" + placedA)),
    });
    expect(blockLine(got.audit)).toContain("tight1 x1");
    for (const t of ["tight2 x1", "tight3 x1", "tight4 x1"]) {
      expect(blockLine(got.freshAudit), t).toContain(t);
    }
    for (const t of ["tp-map", "tp-list", "tp-comma", "tp-dq", "tp-nestlist", "tp-nestmap",
      "tp-dash", "tp-anchor", "tp-tag", "tp-props", "tp-empty", "tp-mixed", "tp-mixed2",
      "tp-nextcolon"]) {
      expect(blockLine(got.positions), t).toContain(`${t} x1`);
    }
    expect(blockLine(got.positions)).toContain("tp-dup x3");
    for (const t of ["sp-one", "sp-tabs", "sp-breaks", "sp-nextline", "sp-list", "sp-dash"]) {
      expect(blockLine(got.spaced), t).toContain(`${t} x1`);
    }
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.tokens, name).toEqual(["_A"]);
    }
  });

  it("executed: tight marks before joined keys, marks that are no mark, and dash joined keys", () => {
    const joined = [
      "foo-targets", "targets-foo", "install-archs", "-targets", "-archs", "foo:targets",
      "pre:archs", "targets.x", ".targets", "targets/x", "targets+x", "targets_x",
      "x_targets", "archs2", "'targets-x'", '"archs "', "'targets foo'",
    ];
    const cases: Record<string, Sdk> = {};
    joined.forEach((key, i) => {
      cases[`j${i}`] = one(v4(
        `undefineds:\n  - meta: {?${key}: [ zzfake-j${i} ], targets: [ real-j${i} ]}\n` + placedA));
    });
    cases.noMark = one(v4(
      "undefineds:\n" +
      "  - a: {note: \"?targets: [ zzfake-q ]\", targets: [ real-q ]}\n" +
      "  - b: {a?targets: [ zzfake-plain ], targets: [ real-plain ]}\n" +
      "  - c: {a ?targets: [ zzfake-joined ], archs: [ real-joined ]}\n" +
      "  - d: {x: 1} # ?targets: [ zzfake-comment ]\n" +
      "  - e: [ -targets: [ zzfake-dash ], -archs: [ zzfake-dash2 ], {targets: [ real-dash ]} ]\n" +
      "  - f: {foo-targets: [ zzfake-hy ], foo:targets: [ zzfake-col ], targets: [ real-hy ]}\n" +
      "  - g: {??targets: [ zzfake-two ], targets: [ real-two ]}\n" +
      "  - note: |\n      ?targets: [ zzfake-scalar ]\n    targets: [ real-scalar ]\n" + placedA));
    const got = readSdks(cases);
    joined.forEach((key, i) => {
      expect(got[`j${i}`].ok, `${key}: ${got[`j${i}`].message}`).toBe(true);
      expect(blockLine(got[`j${i}`]), key).toContain(`real-j${i} x1`);
      expect(got[`j${i}`].census.join("\n"), key).not.toContain("zzfake");
      expect(got[`j${i}`].tokens, key).toEqual(["_A"]);
    });
    for (const t of ["real-q", "real-plain", "real-joined", "real-dash", "real-hy", "real-two",
      "real-scalar"]) {
      expect(blockLine(got.noMark), t).toContain(`${t} x1`);
    }
    expect(got.noMark.census.join("\n")).not.toContain("zzfake");
    expect(got.noMark.tokens).toEqual(["_A"]);
  });
});

describe("the preserved depth, regression, and gate families", () => {
  it("executed: alternating depth under, at, and past 4096, unclosed, and a mismatched closer", () => {
    const got = readCensus({
      under: `undefineds:\n  - targets: ${alternating(500)}\n` + placedA,
      implicit: "undefineds:\n  - meta: " + "[ targets: ".repeat(600) + "[ zzz-imp ]" + "]".repeat(600) + "\n" + placedA,
      tightDeep: "undefineds:\n  - meta: " + "[ {?targets: ".repeat(300) + "[ zzz-tightdeep ]" + "} ]".repeat(300) + "\n" + placedA,
      atLimit: `undefineds:\n  - meta: { targets: ${alternating(2047)} }\n` + placedA,
      atLimitImplicit: "undefineds:\n  - meta: " + "[ archs: ".repeat(4095) + "[ zzz-imp ]" + "]".repeat(4095) + "\n" + placedA,
      past: `undefineds:\n  - targets: ${alternating(2048, "targets", "zzz-over")}\n`,
      unclosedUnder: "undefineds:\n  - meta: " + "[ { targets: ".repeat(1000) + "\n" + placedA,
      unclosedAt: "undefineds:\n  - meta: " + "[ { targets: ".repeat(2048) + "\n" + placedA,
      unclosedPast: "undefineds:\n  - meta: " + "[ { targets: ".repeat(2049) + "\n",
      mismatched: "undefineds: [ { targets: [ zzz-mismatch } ] ]\n" + placedA,
      flat: "undefineds:\n  - targets: [ " +
        Array.from({ length: 211 }, (_, i) => `flat${i}`).join(", ") + " ]\n" + placedA,
    });
    for (const [name, leaf, count] of [
      ["under", "zzz-deep", 502], ["implicit", "zzz-imp", 601],
      ["atLimit", "zzz-deep", 2049], ["atLimitImplicit", "zzz-imp", 4096],
      ["flat", "flat210", 212],
    ] as const) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].named, name).toContain(leaf);
      expect(got[name].named, name).toContain("arm64-ios");
      expect(got[name].block, name).toBe(count);
    }
    expect(got.tightDeep.ok, got.tightDeep.message).toBe(true);
    expect(got.tightDeep.named).toContain("zzz-tightdeep");
    for (const name of ["unclosedUnder", "unclosedAt"]) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].named, name).toContain("arm64-ios");
    }
    expect(got.mismatched.named).toContain("zzz-mismatch");
    for (const name of ["past", "unclosedPast"]) {
      expect(got[name].ok, name).toBe(false);
      expect(got[name].message, name).toContain("FAIL CLOSED");
      expect(got[name].message, name).toContain("more than 4096 levels deep");
      expect(got[name].message, name).not.toContain("RecursionError");
    }
    // Past the limit through sdk_tokens: the partial census exact, count for count.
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

  it("executed: the repair20 counterexamples exact, quotes, dashes, and only the placed symbol", () => {
    const got = readSdks({
      auditAExports: one(v4("exports: [ { targets: [ zzz-expflow ], symbols: [ _A ] } ]\n")),
      auditAUndefineds: one(v4("undefineds: [ { targets: [ zzz-undflow ] } ]\n" + placedA)),
      auditAWrapped: one(v4("reexported-libraries: [ { targets: [ zzz-r1,\n zzz-r2 ], libraries: [ /x ] } ]\n" + placedA)),
      auditAUnknown: one(v4("exports:\n  - targets: [ arm64-ios ]\n    meta: [ { archs: [ zzz-other ] } ]\n    symbols: [ _A ]\n")),
      auditBListMap: one(v4("undefineds:\n  - meta: [ { targets: [ zzz-listmap ] } ]\n" + placedA)),
      quotedScalar: one(v4("exports:\n  - targets: [ arm64-ios ]\n    other: { note: 'targets: [ zzfake-scalar ]' }\n    symbols: [ _A ]\n")),
      dashTabWrapped: one(v4(
        "undefineds:\n  - - targets: [ zzz-dashdash ]\n  -\ttargets: [ zzz-tabdash ]\n" +
        "  - targets: [ aaa,\nzzz: bbb, ccc-keep ]\n" + placedA)),
      quotes: one(v4(
        "undefineds:\n  - meta: [ {note: \"a \\\" targets: [ zzfake-dq ]\", 'targets': [ 'q,comma'," +
        " \"q]bracket\", '{q-brace}', \"a\\\"b\", 'c''d', zzz-real ]}, {note: 'it''s targets: [ zzfake-sq ]'} ]\n" + placedA)),
      censusArm: one(v4("exports: [ { targets: [ arm64-ios ], symbols: [ _P ] } ]\n")),
      boundaries: one(v4(
        "undefineds:\n  - meta: { foo-targets: [ zzfake-1 ], install-archs: [ zzfake-2 ]," +
        " foo:targets: [ zzfake-3 ], targets: [ real-bound ] }\n" +
        "  - meta2: [ -targets: [ zzfake-4 ], {archs: [ real-bound2 ]} ]\n" + placedA)),
    });
    expect(got.auditAExports.tokens).toEqual([]);
    expect(got.censusArm.tokens).toEqual([]);
    expect(blockLine(got.censusArm)).toContain("arm64-ios x1");
    for (const [name, want] of Object.entries({
      auditAExports: ["zzz-expflow x1"], auditAUndefineds: ["zzz-undflow x1"],
      auditAWrapped: ["zzz-r1 x1", "zzz-r2 x1"], auditAUnknown: ["zzz-other x1"],
      auditBListMap: ["zzz-listmap x1"],
      dashTabWrapped: ["zzz-dashdash x1", "zzz-tabdash x1", "ccc-keep x1"],
      quotes: ["'q,comma' x1", "'q]bracket' x1", "'{q-brace}' x1", "zzz-real x1"],
      boundaries: ["real-bound x1", "real-bound2 x1"],
    })) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      for (const t of want) expect(blockLine(got[name]), `${name} ${t}`).toContain(t);
    }
    for (const [name, r] of Object.entries(got)) {
      expect(r.census.join("\n"), name).not.toContain("zzfake");
    }
    expect(blockLine(got.quotes)).toContain("c'd");
    for (const name of ["auditAUndefineds", "auditAWrapped", "auditAUnknown", "auditBListMap",
      "quotedScalar", "dashTabWrapped", "quotes", "boundaries"]) {
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
  });

  it("executed: one CLEAR control, the sentinel failures, and every missing symbol named", () => {
    const probe = v4(
      "undefineds:\n  - meta: {?targets: [ zzz-beside ]}\n" +
      "  targets:\n    - \"a,b\": |\n        targets: [ zzfake-gate ]\n    - zzz-gate\n");
    inTemp((dir) => {
      const r = runCheck(dir, sentinelSdk(probe), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("zzz-beside x1");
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
