import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });
// APPLE MACHINERY, REPAIR32. Both repair31 audits returned NOT CLEAR, one in each
// direction, for one unfinished accounting: an older other section collector blocked clean
// block mappings and nested subtrees holding a block sequence that the document accounting
// had already read whole, and a later mapping indicator inside a plain scalar was read as
// prose by silence, three shapes to a whole gate false CLEAR. The collector judgment is
// retired into the one accounting, a sequence under an accounted key is that key's value at
// every nesting, and the one plain scalar judgment reads the whole text under the shared
// colon indicator rule, tight colon prose staying scalar text. All 19 distinct shapes stand
// below, 9 clean and 10 blocked, at the SDK read and through the whole gate, with their
// blocked siblings and safe, scope, and strict controls. Synthetic fixtures only here; the
// real runner is still owed.
const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair32-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair32-sdk-')",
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
const ZB = "exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _zprobe ]\n";
const T = "\t";
// The 19 required shapes, distinct: 9 clean from Audit A and 10 blocked from Audit B.
const CLEAN: Array<[string, string, string]> = [
  ["a1 block mapping symbols sequence", doc(EB + "undefineds:\n  targets: [ x86_64 ]\n  symbols:\n    - _u\n"), "_e"],
  ["a2 targets sequence symbols flow", doc(EB + "undefineds:\n  targets:\n    - x86_64\n  symbols: [ _u ]\n"), "_e"],
  ["a3 reexported libraries sequence", doc(EB + "reexported-libraries:\n  targets: [ x86_64 ]\n  libraries:\n    - '/y'\n"), "_e"],
  ["a4 key column targets sequence", doc(EB + "undefineds:\n  targets:\n  - x86_64\n  symbols: [ _u ]\n"), "_e"],
  ["a5 notes scalar sequence only", doc(EB + "undefineds:\n  notes:\n    - one\n    - two\n"), "_e"],
  ["a6 meta deep dash block", doc(EB + "meta:\n  deep:\n    - targets: [ x86_64 ]\n      symbols: [ _u ]\n"), "_e"],
  ["a7 meta clients quoted sequence", doc(EB + "meta:\n  clients:\n    - '/a'\n    - \"/b\"\n"), "_e"],
  ["a8 meta block scalar then sequence key", doc(EB + "meta:\n  text: |\n    fake targets: [ arm64-ios ]\n  clients:\n    - one\n"), "_e"],
  ["a9 clean nested subtree", doc(EB + "meta:\n  deep:\n    - targets: [ x86_64 ]\n      notes: { a: b, c: [ x ] }\n"), "_e"],
];
const FLOW_PAIR: [string, string, string] =
  ["a1 flow spelling same section", doc(EB + "undefineds:\n  targets: [ x86_64 ]\n  symbols: [ _u ]\n"), "_e"];
const BLOCKED: Array<[string, string, string]> = [
  ["b10 undefineds second indicator", doc(ZB + "undefineds: junk targets: [ arm64-ios ]\n"), "_zprobe"],
  ["b11 reexported second indicator", doc(ZB + "reexported-libraries: junk targets: [ arm64-ios ]\n"), "_zprobe"],
  ["b12 unknown section second indicator", doc(ZB + "notes: junk targets: [ arm64-ios ]\n"), "_zprobe"],
  ["b13 nested unknown second indicator", doc(ZB + "meta:\n  notes: junk targets: [ arm64-ios ]\n"), "_zprobe"],
  ["b14 notes in undefineds dash mapping", doc(ZB + "undefineds:\n  - targets: [ x86_64 ]\n    notes: junk targets: [ arm64-ios ]\n"), "_zprobe"],
  ["b15 notes indicator in exports block", doc("exports:\n  - targets: [ arm64e-ios ]\n    notes: junk: more\n    symbols: [ _zprobe ]\n"), "_zprobe"],
  ["b16 indicator naming no arm64", doc(ZB + "notes: junk: more\n"), "_zprobe"],
  ["b17 alias key after plain opening", doc(ZB + "notes: junk *a: [ arm64-ios ]\n"), "_zprobe"],
  ["b18 merge after plain opening", doc(ZB + "notes: junk <<: *a\n"), "_zprobe"],
  ["b19 second indicator at line end", doc(ZB + "notes: junk targets:\n"), "_zprobe"],
];
// The blocked siblings: the retired collector took no blocking judgment with it, and the
// plain scalar judgment rests on the indicator, never on position or on what it names.
const SIBLINGS: Array<[string, string, string]> = [
  ["s1 arm64 beside symbols sequence", doc(EB + "undefineds:\n  targets: [ arm64-ios ]\n  symbols:\n    - _u\n"), "_e"],
  ["s1 duplicated symbols one sequence", doc(EB + "undefineds:\n  targets: [ x86_64 ]\n  symbols: [ _u ]\n  symbols:\n    - _v\n"), "_e"],
  ["s2 arm64 in targets sequence", doc(EB + "undefineds:\n  targets:\n    - arm64-ios\n  symbols: [ _u ]\n"), "_e"],
  ["s2 alias item targets sequence", doc(EB + "undefineds:\n  targets:\n    - *a\n  symbols: [ _u ]\n"), "_e"],
  ["s3 arm64 reexported sequence", doc(EB + "reexported-libraries:\n  targets: [ arm64-ios ]\n  libraries:\n    - '/y'\n"), "_e"],
  ["s3 arm64 key column sequence", doc(EB + "undefineds:\n  targets:\n  - arm64-ios\n  symbols: [ _u ]\n"), "_e"],
  ["s4 tab sequence item", doc(EB + `undefineds:\n  targets: [ x86_64 ]\n  symbols:\n${T}- _u\n`), "_e"],
  ["s4 stray in mapping holding sequence", doc(EB + "undefineds:\n  targets: [ x86_64 ]\n  strayjunk\n  symbols:\n    - _u\n"), "_e"],
  ["s5 deep dash arm64", doc(EB + "meta:\n  deep:\n    - targets: [ arm64-ios ]\n"), "_e"],
  ["s5 duplicated known nested subtree", doc(EB + "meta:\n  deep:\n    - targets: [ x86_64 ]\n      symbols: [ _u ]\n      symbols: [ _v ]\n      notes: { a: b }\n"), "_e"],
  ["s5 alias beside nested sequence", doc(EB + "meta:\n  deep:\n    clients:\n      - one\n    notes: *a\n"), "_e"],
  ["s5 merge beside nested sequence", doc(EB + "meta:\n  deep:\n    clients:\n      - one\n    <<: *a\n"), "_e"],
  ["s6 stray before first dash", doc(EB + "undefineds:\n  strayjunk\n  - targets: [ x86_64 ]\n"), "_e"],
  ["s6 mapping beside dash same level", doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n  symbols: [ _u ]\n"), "_e"],
  ["s6 empty dash item", doc(EB + "undefineds:\n  -\n  - targets: [ x86_64 ]\n"), "_e"],
  ["s6 dash dash line", doc(EB + "undefineds:\n  - - targets: [ x86_64 ]\n"), "_e"],
  ["s7 indicator on continuation line", doc(EB + "notes: junk\n  targets: [ arm64-ios ]\n"), "_e"],
  ["s7 indicator inside flow list", doc(EB + "notes: [ junk targets: [ arm64-ios ] ]\n"), "_e"],
  ["s8 plain sequence item indicator", doc(EB + "notes:\n  - junk targets: [ arm64-ios ]\n"), "_e"],
  ["s8 plain section body following line", doc(EB + "notes:\n  junk targets: [ arm64-ios ]\n"), "_e"],
  ["s8 plain install name indicator", doc(EB, E, "4", "junk targets: [ arm64-ios ]"), "_e"],
  ["s9 indicator naming archs", doc(EB + "notes: junk archs: [ arm64 ]\n"), "_e"],
  ["s9 x86 after several plain words", doc(EB + "notes: one two three four targets: [ x86_64 ]\n"), "_e"],
  ["s9 indicator inside plain brackets", doc(EB + "notes: junk [ targets: arm64-ios ]\n"), "_e"],
  ["s9 separation before and after colon", doc(EB + "notes: junk targets : [ arm64-ios ]\n"), "_e"],
  ["s9 line end indicator nested no arm64", doc(EB + "meta:\n  deep:\n    notes: junk other:\n"), "_e"],
  ["s10 tab separation after colon", doc(EB + `notes: junk targets:${T}[ arm64-ios ]\n`), "_e"],
  ["s10 colon before flow separator", doc(EB + "notes: [ junk:, x ]\n"), "_e"],
  ["s10 colon before mapping close", doc(EB + "notes: { a: junk: }\n"), "_e"],
  ["s10 colon before list close", doc(EB + "notes: [ junk: ]\n"), "_e"],
];

describe("repair32 one accounting, plain scalars read whole", () => {
  it("executed: all 19 audit shapes and the flow pair, SDK read", () => {
    const cases: Record<string, Sdk> = {};
    for (const [name, body] of [...CLEAN, FLOW_PAIR, ...BLOCKED]) cases[name] = one(body);
    const got = readSdks(cases);
    expect(CLEAN).toHaveLength(9);
    expect(BLOCKED).toHaveLength(10);
    for (const [name, , sym] of [...CLEAN, FLOW_PAIR]) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].tokens, name).toEqual([sym]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    // The pair proves spelling no longer decides, and the clean census entry stands.
    expect(got[CLEAN[0][0]].census).toEqual(got[FLOW_PAIR[0]].census);
    expect(got[CLEAN[0][0]].census.join("\n")).toContain("x86_64 x1");
    for (const [name, , sym] of BLOCKED) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].tokens, name).not.toContain(sym);
      expect(got[name].tokens, name).toEqual([]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: every blocked sibling, fallback 0, SDK read", () => {
    const cases: Record<string, Sdk> = {};
    for (const [name, body] of SIBLINGS) cases[name] = one(body);
    const got = readSdks(cases);
    expect(SIBLINGS).toHaveLength(30);
    for (const [name, , sym] of SIBLINGS) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].tokens, name).not.toContain(sym);
      expect(got[name].tokens, name).toEqual([]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: no overreach, tight colons, safe, scope, and strict", () => {
    const cleanDoc = doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _clean ]\n");
    const cleanSeqDoc = doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _cleanSeq ]\n" +
      "undefineds:\n  targets: [ x86_64 ]\n  symbols:\n    - _u\n");
    const blockedDocs: Record<string, string> = {
      indicator: BLOCKED[0][1],
      noDash: doc(EB + "undefineds:\n  symbols: [ _u ]\n  symbols: [ _v ]\n"),
      aliasKey: doc(EB + "undefineds:\n  - { *a: [ x86_64 ] }\n"),
      nested: doc(EB + "notes:\n  deep:\n    symbols: [ _u ]\n    symbols: [ _v ]\n"),
      valued: doc(EB + "undefineds: junk\n  targets: [ x86_64 ]\n"),
      tab: doc(EB + `undefineds:\n${T}- targets: [ x86_64 ]\n`),
      escape: doc(EB + 'undefineds:\n  - targets: [ "\\x61rm64-ios" ]\n'),
    };
    const strict = (place: string, rest: string) => one(doc(
      `exports:\n  - ${place}\n    symbols: [ _strict ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n` + rest));
    const stops: Record<string, string> = {
      indicatorOther: "undefineds: junk targets: [ arm64-ios ]\n",
      indicatorUnknown: "notes: junk: more\n",
      indicatorNested: "meta:\n  deep:\n    notes: junk other:\n",
      tab: `undefineds:\n${T}- targets: [ x86_64 ]\n`,
      noDash: "undefineds:\n  symbols: [ _u ]\n  symbols: [ _v ]\n",
      valued: "undefineds: junk\n  targets: [ x86_64 ]\n",
      flowRoot: "undefineds: [ { targets: [ x86_64 ] } ] junk\n",
      escape: 'undefineds:\n  - targets: [ "\\x61rm64-ios" ]\n',
      aliasKey: "undefineds:\n  - { *a: [ x86_64 ] }\n",
      nested: "notes:\n  deep:\n    symbols: [ _u ]\n    symbols: [ _v ]\n",
    };
    const cases: Record<string, Sdk> = {
      tightUrl: one(doc(EB + "notes: https://example.com/a:b\n")),
      tightTime: one(doc(EB + "notes: at 12:30 sharp\n")),
      tightRatio: one(doc(EB + "notes: a 3:2 ratio\n")),
      tightWord: one(doc(EB + "notes: a:b c:d\n")),
      bracketsNoIndicator: one(doc(EB + "notes: junk [ arm64-ios ] here\n")),
      comment: one(doc("# junk targets: [ arm64-ios ]\n" + EB)),
      trailingComment: one(doc("exports:\n  - targets: [ arm64e-ios ] # junk targets: [ arm64-ios ]\n    symbols: [ _e ] # don't\n")),
      installProse: one(doc(EB, E, "4", "'/usr/lib/arm64-ios/libx.dylib'")),
      blockScalar: one(doc(EB + 'notes: |\n  - targets: [ arm64-ios ]\n  junk: more "\\x61" *a <<: *b\n')),
      foldedScalar: one(doc(EB + 'notes: >\n  - targets: [ arm64-ios ]\n  junk: more "\\x61" *a <<: *b\n')),
      quotedIndicator: one(doc(EB + "notes: 'junk targets: [ arm64-ios ]'\n")),
      quotedListFake: one(doc(EB, E, "4", "'/x'", "notes: '[ arm64-ios ]'\n")),
      plainMultiline: one(doc(EB + "notes: some prose arm64-ios\n  more prose targets arm64\n")),
      cleanScalarSection: one(doc(EB + "undefineds: junk\n")),
      cleanScalarBody: one(doc(EB + "notes:\n  junk prose arm64-ios\n")),
      symbolNames: one(doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _e, arm64-ios, arm64 ]\n")),
      bareArmTargets: one(doc(EB + "undefineds:\n  - targets: [ arm64 ]\n")),
      archsArmIos: one(doc(EB + "undefineds:\n  - archs: [ arm64-ios ]\n")),
      emptyList: one(doc(EB + "undefineds:\n  - targets: [ ]\n")),
      emptySection: one(doc(EB + "notes:\n")),
      duplicatedUnknown: one(doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    notes: a\n    notes: b\n")),
      duplicatedUnknownFlow: one(doc(EB + "undefineds:\n  - { targets: [ x86_64 ], notes: a, notes: b }\n")),
      duplicatedUnknownNested: one(doc(EB + "notes:\n  deep:\n    notes: a\n    notes: b\n")),
      cleanUndFlow: one(doc(EB + "undefineds:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _u ]\n")),
      cleanUndSeq: one(doc(EB + "undefineds:\n  - targets:\n      - arm64e-ios\n    symbols: [ _u ]\n")),
      cleanReexportedFlow: one(doc(EB + "reexported-libraries:\n  - targets: [ arm64e-ios ]\n    libraries: [ '/y' ]\n")),
      cleanReexportedSeq: one(doc(EB + "reexported-libraries:\n  - targets:\n      - arm64e-ios\n    libraries: [ '/y' ]\n")),
      cleanFlowMappingE: one(doc(EB + "undefineds:\n  - { targets: [ arm64e-ios ], symbols: [ _u ] }\n")),
      cleanFlowMappingX: one(doc(EB + "undefineds:\n  - { targets: [ x86_64 ], symbols: [ _u ] }\n")),
      cleanFlowSection: one(doc(EB + "undefineds: [ { targets: [ arm64e-ios ], symbols: [ _u ] } ]\n")),
      cleanBlockMappingFlow: one(doc(EB + "undefineds:\n  targets: [ x86_64 ]\n  symbols: [ _u ]\n")),
      cleanBlockMappingSeq: one(doc(EB + "undefineds:\n  targets: [ x86_64 ]\n  symbols:\n    - _u\n")),
      cleanNested: one(doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    notes:\n      - targets: [ x86_64 ]\n        symbols: [ _u ]\n")),
      cleanKeys: one(doc(EB + "undefineds:\n  - { 'targets': [ x86_64 ], \"symbols\": [ _u ], notes: a }\n")),
      cleanQuotedEntries: one(doc(EB + "undefineds:\n  - targets: [ 'x86_64', \"arm64e-ios\" ]\n")),
      singleQuotedBackslash: one(doc(EB + "undefineds:\n  - targets: [ 'x86\\64' ]\n")),
      escapeInstall: one(doc(EB, E, "4", '"/x\\x61"')),
      censusTapi: one(doc(EB + "undefineds:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _u ]\n" +
        "reexported-libraries:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    libraries: [ '/y' ]\n")),
      allowableFlagsFlow: one(doc(EB, E, "4", "'/x'", "allowable-clients: [ '/a', '/b' ]\nflags: [ flat_namespace ]\n")),
      allowableFlagsSeq: one(doc(EB, E, "4", "'/x'",
        "allowable-clients:\n  - '/usr/lib/liba.dylib'\n  - '/usr/lib/libb.dylib'\nflags:\n  - flat_namespace\n  - not_app_extension_safe\n")),
      parentUmbrella: one(doc(EB, E, "4", "'/x'", "parent-umbrella: Foo\ncurrent-version: 1.2.3\n")),
    };
    for (const [name, body] of Object.entries(blockedDocs)) {
      cases[`cleanAfter_${name}`] = one(body + cleanDoc);
      cases[`cleanBefore_${name}`] = one(cleanDoc + body);
    }
    cases["seqAfter_blocked"] = one(blockedDocs.indicator + cleanSeqDoc);
    cases["seqBefore_blocked"] = one(cleanSeqDoc + blockedDocs.indicator);
    for (const [name, rest] of Object.entries(stops)) {
      cases[`strictTargets_${name}`] = strict("targets: [ arm64-ios ]", rest);
      cases[`strictArchs_${name}`] = strict("archs: [ arm64 ]", rest);
    }
    const got = readSdks(cases);
    expect(Object.keys(cases)).toHaveLength(77);
    for (const [name, r] of Object.entries(got)) expect(r.ok, `${name}: ${r.message}`).toBe(true);
    for (const name of Object.keys(cases).filter((n) => !n.includes("_"))) {
      expect(got[name].tokens, name).toContain("_e");
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    expect(got.symbolNames.tokens).toEqual(["_e", "arm64", "arm64-ios"]);
    expect(got.cleanBlockMappingSeq.census).toEqual(got.cleanBlockMappingFlow.census);
    for (const name of Object.keys(cases).filter((n) => n.startsWith("clean") && n.includes("_"))) {
      expect(got[name].tokens, name).toEqual(["_clean"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    for (const name of ["seqAfter_blocked", "seqBefore_blocked"]) {
      expect(got[name].tokens, name).toEqual(["_cleanSeq"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    for (const name of Object.keys(cases).filter((n) => n.startsWith("strict"))) {
      expect(got[name].tokens, name).toEqual(["_strict"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: every shape through the whole gate, clean clear, blocked no CLEAR", () => {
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
    const controls: Array<[string, string, string]> = [
      ["tight url", doc(EB + "notes: https://example.com/a:b\n"), "_e"],
      ["tight time and ratio", doc(EB + "notes: at 12:30 a 3:2 ratio\n"), "_e"],
      ["tight word and brackets", doc(EB + "notes: a:b junk [ arm64-ios ]\n"), "_e"],
      ["block scalar fake", doc(EB + 'notes: |\n  - targets: [ arm64-ios ]\n  junk: more *a <<: *b\n'), "_e"],
      ["folded scalar fake", doc(EB + 'notes: >\n  - targets: [ arm64-ios ]\n  junk: more *a <<: *b\n'), "_e"],
      ["quoted indicator text", doc(EB + "notes: 'junk targets: [ arm64-ios ]'\n"), "_e"],
      ["comment fake", doc("# junk targets: [ arm64-ios ]\n" + EB), "_e"],
      ["plain multiline prose", doc(EB + "notes: some prose arm64-ios\n  more prose targets arm64\n"), "_e"],
      ["clean census shaped", doc(EB + "undefineds:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _u ]\n"), "_e"],
      ["allowable and flags sequences", doc(EB, E, "4", "'/x'",
        "allowable-clients:\n  - '/usr/lib/liba.dylib'\nflags:\n  - flat_namespace\n"), "_e"],
    ];
    for (const [name, body, sym] of [...CLEAN, FLOW_PAIR, ...controls]) {
      const r = gate(body, sym);
      expect(r.status, `${name}: ${r.text}`).toBe(0);
      expect(r.report.match(/^RESULT:/gm), name).toHaveLength(1);
      expect(r.report, name).toContain("RESULT: CLEAR.");
      expect(r.report, name).toContain("fallback blocks placed: 1");
    }
    for (const [name, body, sym] of [...BLOCKED, ...SIBLINGS]) {
      const r = gate(body, sym);
      expect(r.status, `${name}: ${r.text}`).toBe(1);
      expect(r.report, name).toContain("UNRESOLVED (1)");
      expect(r.report, name).toContain(sym);
      expect(r.report, name).toContain("fallback blocks placed: 0");
      expect(r.report, name).not.toContain("RESULT: CLEAR");
    }
  });
});
