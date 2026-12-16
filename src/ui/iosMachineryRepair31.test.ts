import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });
// APPLE MACHINERY, REPAIR31. Both repair30 audits returned NOT CLEAR for neighboring
// boundaries of one root: the accounting reached only the structure its collectors recognized,
// so a tab block, a no dash section, a valued deeper mapping, an unjudged flow root, a double
// quoted escape, an alias or merge key, and an ambiguous nested subtree could leave no record,
// and absence of a record was read as absence of arm64, eight shapes to a whole gate false
// CLEAR. One structural invariant now accounts every line and node of a fallback candidate
// exactly once as readable evidence, non placement content read whole, or blocking evidence.
// All 25 distinct counterexamples stand below, at the SDK read and through the whole gate, with
// beside, neighboring, safe, scope, and strict controls. Synthetic fixtures only here; the real
// runner is still owed.
const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair31-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair31-sdk-')",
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

const E = "[ arm64e-ios, arm64e.x1-ios ]";
const doc = (body: string, file = E, version = "4", install = "'/x'", extra = "") =>
  `--- !tapi-tbd\ntbd-version: ${version}\ntargets: ${file}\n${extra}install-name: ${install}\n${body}...\n`;
const exp = (targets: string, sym = "_probe") => `exports:\n  - targets: [ ${targets} ]\n    symbols: [ ${sym} ]\n`;




const EB = "exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n";
const QB = "exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _probeQ ]\n";
const T = "\t";
// The 25 required counterexamples, distinct, 11 from Audit A and 14 from Audit B.
const COUNTER: Array<[string, string, string]> = [
  ["a1 tab ambiguous dash block", doc(EB + `undefineds:\n${T}- targets: [ x86_64 ]\n${T}  symbols: [ _u ]\n${T}  symbols: [ _v ]\n`), "_e"],
  ["a2 tab stray", doc(EB + `undefineds:\n${T}- targets: [ x86_64 ]\n${T}  strayjunk\n`), "_e"],
  ["a3 no dash duplicated symbols no targets", doc(EB + "undefineds:\n  symbols: [ _u ]\n  symbols: [ _v ]\n"), "_e"],
  ["a4 stray then targets no dash", doc(EB + "undefineds:\n  strayjunk\n  targets: [ x86_64 ]\n"), "_e"],
  ["a5 valued scalar deeper mapping", doc(EB + "undefineds: junk\n  targets: [ arm64-ios ]\n"), "_e"],
  ["a6 valued quoted deeper mapping", doc(EB + "undefineds: 'junk'\n  targets: [ arm64-ios ]\n"), "_e"],
  ["a7 flow section trailing junk", doc(EB + "undefineds: [ { targets: [ x86_64 ] } ] junk\n"), "_e"],
  ["a8 flow section alias item", doc(EB + "undefineds: [ *a ]\n"), "_e"],
  ["a9 escape placement item", doc(EB + 'undefineds:\n  - targets: [ "\\x61rm64-ios" ]\n    symbols: [ _u ]\n'), "_e"],
  ["a10 escape flow mapping key", doc(EB + 'undefineds:\n  - { "t\\x61rgets": [ arm64-ios ], symbols: [ _u ] }\n'), "_e"],
  ["a11 nested unknown ambiguous", doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    notes:\n      - symbols: [ _u ]\n        symbols: [ _v ]\n"), "_e"],
  ["b12 alias flow key exact", doc(QB + "undefineds:\n  - { *a: [ arm64-ios ], symbols: [ _u ] }\n", E, "4", "'/x'", "meta: &a targets\n"), "_probeQ"],
  ["b13 alias flow key x86", doc(QB + "undefineds:\n  - { *a: [ x86_64 ], symbols: [ _u ] }\n", E, "4", "'/x'", "meta: &a targets\n"), "_probeQ"],
  ["b14 alias flow key no anchor", doc(QB + "undefineds:\n  - { *a: [ arm64-ios ], symbols: [ _u ] }\n"), "_probeQ"],
  ["b15 alias nested flow mapping", doc(QB + "undefineds:\n  - { notes: { *a: [ arm64-ios ] }, symbols: [ _u ] }\n"), "_probeQ"],
  ["b16 alias flow section", doc(QB + "undefineds: [ { *a: [ arm64-ios ] } ]\n"), "_probeQ"],
  ["b17 alias reexported libraries", doc(QB + "reexported-libraries:\n  - { *a: [ arm64-ios ], libraries: [ '/y' ] }\n"), "_probeQ"],
  ["b18 alias unknown section", doc(QB + "notes:\n  - { *a: [ arm64-ios ] }\n"), "_probeQ"],
  ["b19 alias file level flow", doc(QB, E, "4", "'/x'", "meta: { *a: [ arm64-ios ] }\n"), "_probeQ"],
  ["b20 valued alias section", doc(QB + "undefineds: *a\n", E, "4", "'/x'", "meta: &a arm64-ios\n"), "_probeQ"],
  ["b21 alias section body", doc(QB + "undefineds:\n  *a\n", E, "4", "'/x'", "meta: &a arm64-ios\n"), "_probeQ"],
  ["b22 merge section", doc(QB + "undefineds:\n  <<: *a\n"), "_probeQ"],
  ["b23 no dash duplicated symbols with targets", doc(QB + "undefineds:\n  targets: [ x86_64 ]\n  symbols: [ _u ]\n  symbols: [ _v ]\n"), "_probeQ"],
  ["b24 no dash duplicated targets", doc(QB + "undefineds:\n  targets: [ x86_64 ]\n  targets: [ x86_64 ]\n  symbols: [ _u ]\n"), "_probeQ"],
  ["b25 duplicated symbols then stray", doc(QB + "undefineds:\n  symbols: [ _u ]\n  symbols: [ _v ]\n  strayjunk\n"), "_probeQ"],
];
const BESIDE: Array<[string, string, string]> = [
  ["a3 duplicated symbols dash block", doc(EB + "undefineds:\n  - symbols: [ _u ]\n    symbols: [ _v ]\n"), "_e"],
  ["a3 mapping with later dash", doc(EB + "undefineds:\n  symbols: [ _u ]\n  symbols: [ _v ]\n  - targets: [ x86_64 ]\n"), "_e"],
  ["b23 dash after same mapping", doc(QB + "undefineds:\n  targets: [ x86_64 ]\n  symbols: [ _u ]\n  symbols: [ _v ]\n  - targets: [ x86_64 ]\n"), "_probeQ"],
];
const TAB_EXPORTS = doc(`exports:\n${T}- targets: [ arm64e-ios ]\n${T}  symbols: [ _e ]\n`);

describe("repair31 whole accounting of every line and node", () => {
  it("executed: all 25 audit counterexamples and beside cases, fallback 0, SDK read", () => {
    const cases: Record<string, Sdk> = { "tab exports refused": one(TAB_EXPORTS) };
    for (const [name, body] of [...COUNTER, ...BESIDE]) cases[name] = one(body);
    const got = readSdks(cases);
    expect(COUNTER).toHaveLength(25);
    for (const [name, , sym] of [...COUNTER, ...BESIDE]) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].tokens, name).not.toContain(sym);
      expect(got[name].tokens, name).toEqual([]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
    expect(got["tab exports refused"].ok).toBe(false);
    // The census still prints what it saw; the blocking record stands beside the listing.
    expect(got["a1 tab ambiguous dash block"].census.join("\n")).toContain("x86_64");
  });

  it("executed: neighboring tab, section, continuation, flow, key, and subtree shapes", () => {
    const cases: Record<string, Sdk> = {};
    const add = (name: string, rest: string) => { cases[name] = one(doc(EB + rest)); };
    add("tab mapping", `undefineds:\n${T}targets: [ x86_64 ]\n`);
    add("tab clean dash", `undefineds:\n${T}- targets: [ x86_64 ]\n`);
    add("tab flow continuation", `undefineds:\n  - targets: [ x86_64,\n${T}arm64e-ios ]\n`);
    add("mapping beside dash", "undefineds:\n  - targets: [ x86_64 ]\n  symbols: [ _u ]\n");
    add("merge flow", "notes: { <<: x }\n");
    add("alias block key", "undefineds:\n  *a: [ x86_64 ]\n");
    add("escape sequence", 'undefineds:\n  - targets:\n      - "\\x61rm64-ios"\n');
    add("spaced flow key", "notes: { a : x }\n");
    add("tight flow key", "notes: { targets:[ x86_64 ] }\n");
    add("explicit block", "undefineds:\n  ? targets\n  : [ x86_64 ]\n");
    add("anchored plain", "meta: &a junk\n");
    add("alias symbols", "undefineds:\n  - targets: [ x86_64 ]\n    symbols: [ *a ]\n");
    add("flow container key", "notes: { [ a ]: x }\n");
    add("flow implicit mapping", "notes: [ a: b ]\n");
    add("flow stray item", "notes: { a }\n");
    add("valued flow deeper", "undefineds: [ ]\n  targets: [ x86_64 ]\n");
    add("valued plain flow", "notes: junk\n  [ x ]\n");
    add("nested stray", "notes:\n  deep:\n    - symbols: [ _u ]\n      strayjunk\n");
    add("nested duplicated", "notes:\n  a:\n    b:\n      symbols: [ _u ]\n      symbols: [ _v ]\n");
    add("nested bare list", "notes:\n  deep:\n    - [ x86_64 ]\n");
    add("empty dash", "notes:\n  -\n  - x\n");
    add("quoted trailing", "notes: 'x' junk\n");
    add("dash plain structure", "notes:\n  - prose\n    targets: [ x86_64 ]\n");
    add("following flow junk", "undefineds:\n  [ { targets: [ x86_64 ] } ] junk\n");
    cases["escape file archs"] = one(doc(EB, E, "4", "'/x'", 'archs: [ "\\x61rm64" ]\n'));
    cases["nested exports duplicated"] = one(doc(
      "exports:\n  - targets: [ arm64e-ios ]\n    notes:\n      - symbols: [ _u ]\n        symbols: [ _v ]\n    symbols: [ _e ]\n"));
    const got = readSdks(cases);
    expect(Object.keys(cases)).toHaveLength(26);
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.tokens, name).toEqual([]);
      expect(r.census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: the accounting did not overreach, safe, scope, and strict", () => {
    const cleanDoc = doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _clean ]\n");
    const blocked: Record<string, string> = {
      noDash: COUNTER[2][1], aliasKey: COUNTER[13][1], nested: COUNTER[10][1],
      valued: COUNTER[4][1],
    };
    const strict = (place: string, rest: string) => one(doc(
      `exports:\n  - ${place}\n    symbols: [ _strict ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n` + rest));
    const stops: Record<string, string> = {
      tab: `undefineds:\n${T}- targets: [ x86_64 ]\n`,
      noDash: "undefineds:\n  symbols: [ _u ]\n  symbols: [ _v ]\n",
      valued: "undefineds: junk\n  targets: [ x86_64 ]\n",
      flowRoot: "undefineds: [ { targets: [ x86_64 ] } ] junk\n",
      escape: 'undefineds:\n  - targets: [ "\\x61rm64-ios" ]\n',
      aliasKey: "undefineds:\n  - { *a: [ x86_64 ] }\n",
      nested: "notes:\n  deep:\n    symbols: [ _u ]\n    symbols: [ _v ]\n",
    };
    const cases: Record<string, Sdk> = {
      comment: one(doc("# arm64-ios targets: [ arm64-ios ]\n" + EB)),
      trailingComment: one(doc("exports:\n  - targets: [ arm64e-ios ] # arm64-ios\n    symbols: [ _e ] # don't\n")),
      installProse: one(doc(EB, E, "4", "'/usr/lib/arm64-ios/libx.dylib'")),
      blockScalar: one(doc(EB + 'notes: |\n  - targets: [ arm64-ios ]\n  targets: [ arm64-ios ]\n  "\\x61" *a\n    strayjunk\n')),
      quotedScalar: one(doc(EB + "notes: 'start\n  - targets: [ arm64-ios ]\n  end'\n")),
      quotedListFake: one(doc(EB, E, "4", "'/x'", "notes: '[ arm64-ios ]'\n")),
      plainMultiline: one(doc(EB + "notes: some prose arm64-ios\n  more prose targets arm64\n")),
      cleanScalarSection: one(doc(EB + "undefineds: junk\n")),
      symbolNames: one(doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _e, arm64-ios, arm64 ]\n")),
      bareArmTargets: one(doc(EB + "undefineds:\n  - targets: [ arm64 ]\n")),
      archsArmIos: one(doc(EB + "undefineds:\n  - archs: [ arm64-ios ]\n")),
      emptyList: one(doc(EB + "undefineds:\n  - targets: [ ]\n")),
      duplicatedUnknown: one(doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    notes: a\n    notes: b\n")),
      duplicatedUnknownFlow: one(doc(EB + "undefineds:\n  - { targets: [ x86_64 ], notes: a, notes: b }\n")),
      duplicatedUnknownNested: one(doc(EB + "notes:\n  deep:\n    notes: a\n    notes: b\n")),
      cleanUnd: one(doc(EB + "undefineds:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _u ]\n")),
      cleanReexported: one(doc(EB + "reexported-libraries:\n  - targets: [ arm64e-ios ]\n    libraries: [ '/y' ]\n")),
      cleanSeqUnd: one(doc(EB + "undefineds:\n  - targets:\n      - arm64e-ios\n    symbols: [ _u ]\n")),
      cleanSeqReexported: one(doc(EB + "reexported-libraries:\n  - targets:\n      - arm64e-ios\n    libraries: [ '/y' ]\n")),
      cleanFlowMappingE: one(doc(EB + "undefineds:\n  - { targets: [ arm64e-ios ], symbols: [ _u ] }\n")),
      cleanFlowMappingX: one(doc(EB + "undefineds:\n  - { targets: [ x86_64 ], symbols: [ _u ] }\n")),
      cleanFlowSection: one(doc(EB + "undefineds: [ { targets: [ arm64e-ios ], symbols: [ _u ] } ]\n")),
      cleanBlockMapping: one(doc(EB + "undefineds:\n  targets: [ x86_64 ]\n  symbols: [ _u ]\n")),
      cleanNested: one(doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    notes:\n      - targets: [ x86_64 ]\n        symbols: [ _u ]\n")),
      cleanKeys: one(doc(EB + "undefineds:\n  - { 'targets': [ x86_64 ], \"symbols\": [ _u ], notes: a }\n")),
      cleanQuotedEntries: one(doc(EB + "undefineds:\n  - targets: [ 'x86_64', \"arm64e-ios\" ]\n")),
      allowableFlagsFlow: one(doc(EB, E, "4", "'/x'", "allowable-clients: [ '/a', '/b' ]\nflags: [ flat_namespace ]\n")),
      allowableFlagsSeq: one(doc(EB, E, "4", "'/x'",
        "allowable-clients:\n  - '/usr/lib/liba.dylib'\n  - '/usr/lib/libb.dylib'\nflags:\n  - flat_namespace\n  - not_app_extension_safe\n")),
      parentUmbrella: one(doc(EB, E, "4", "'/x'", "parent-umbrella: Foo\ncurrent-version: 1.2.3\n")),
    };
    for (const [name, body] of Object.entries(blocked)) {
      cases[`cleanAfter_${name}`] = one(body + cleanDoc);
      cases[`cleanBefore_${name}`] = one(cleanDoc + body);
    }
    for (const [name, rest] of Object.entries(stops)) {
      cases[`strictTargets_${name}`] = strict("targets: [ arm64-ios ]", rest);
      cases[`strictArchs_${name}`] = strict("archs: [ arm64 ]", rest);
    }
    const got = readSdks(cases);
    expect(Object.keys(cases)).toHaveLength(51);
    for (const [name, r] of Object.entries(got)) expect(r.ok, `${name}: ${r.message}`).toBe(true);
    for (const name of Object.keys(cases).filter((n) =>
        !n.startsWith("cleanAfter") && !n.startsWith("cleanBefore") && !n.startsWith("strict"))) {
      expect(got[name].tokens, name).toContain("_e");
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    expect(got.symbolNames.tokens).toEqual(["_e", "arm64", "arm64-ios"]);
    for (const name of Object.keys(cases).filter((n) => n.includes("_") && !n.startsWith("strict"))) {
      expect(got[name].tokens, name).toEqual(["_clean"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    for (const name of Object.keys(cases).filter((n) => n.startsWith("strict"))) {
      expect(got[name].tokens, name).toEqual(["_strict"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: every counterexample through the whole gate, no CLEAR, clean controls clear", () => {
    const strict = (sym: string) => doc(exp("arm64-ios", sym), "[ arm64-ios ]");
    const sentinels: Sdk = {
      "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
        doc("exports:\n  - targets: [ arm64-ios ]\n    objc-classes: [ NSString ]\n", "[ arm64-ios ]"),
      "usr/lib/libobjc.A.tbd": strict("_objc_msgSend"),
      "usr/lib/libSystem.B.tbd": strict("_strlen"),
      "usr/lib/swift/libswiftCore.tbd": strict("_swift_once"),
    };
    const gate = (body: string, sym: string) => inTemp((dir) => runCheck(dir,
      { ...sentinels, "usr/lib/libProbe.tbd": body },
      { LabelLeaf: { defined: def("_main"),
        undefined: und(...SENTINEL_REFS, [sym, "libProbe"]) } }));
    for (const [name, body, sym] of [...COUNTER, ...BESIDE]) {
      const r = gate(body, sym);
      expect(r.status, `${name}: ${r.text}`).toBe(1);
      expect(r.report, name).toContain("UNRESOLVED (1)");
      expect(r.report, name).toContain(sym);
      expect(r.report, name).toContain("fallback blocks placed: 0");
      expect(r.report, name).not.toContain("RESULT: CLEAR");
    }
    const refused = gate(TAB_EXPORTS, "_e");
    expect(refused.status).toBe(1);
    expect(refused.report + refused.text).not.toContain("RESULT: CLEAR");
    const clean: Array<[string, string]> = [
      ["clean block mapping and nested", doc(EB +
        "undefineds:\n  targets: [ x86_64 ]\n  symbols: [ _u ]\nnotes:\n  deep:\n    targets: [ x86_64 ]\n")],
      ["clean flow section and sequences", doc(EB +
        "undefineds: [ { targets: [ arm64e-ios ], symbols: [ _u ] } ]\n", E, "4", "'/x'",
        "allowable-clients:\n  - '/usr/lib/liba.dylib'\nflags:\n  - flat_namespace\n")],
      ["block scalar fake", doc(EB + 'notes: |\n  - targets: [ arm64-ios ]\n  "\\x61" *a\n')],
      ["clean census shaped", doc(EB + "undefineds:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _u ]\n")],
    ];
    for (const [name, body] of clean) {
      const r = gate(body, "_e");
      expect(r.status, `${name}: ${r.text}`).toBe(0);
      expect(r.report.match(/^RESULT:/gm), name).toHaveLength(1);
      expect(r.report, name).toContain("RESULT: CLEAR.");
      expect(r.report, name).toContain("fallback blocks placed: 1");
    }
  });
});
