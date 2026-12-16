import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });
// APPLE MACHINERY, REPAIR30. Both repair29 audits returned NOT CLEAR for neighboring shapes
// of one root: eligibility evidence could still lose a block, a section, or a placement this
// parser cannot place or read, and absence of a record was then read as absence of arm64. An
// unclosed quoted placement list was judged readable, an alias flow item was read as a clean
// token, junk after a placement list inside a flow mapping was never examined, a stray line
// erased an ambiguity with its discarded record, and a valued section line erased its dash
// block, each family to a full gate CLEAR. The accounting is now whole: every placement key
// the gate can see, every dash block in every section, and every section line is readable
// evidence, non placement content read whole, or blocking evidence. Every counterexample from
// both audits stands below distinct, at the SDK read and through the whole gate, with the
// clean controls that prove the accounting did not overreach. Synthetic fixtures only here;
// the real runner is still owed.
const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair30-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair30-sdk-')",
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
const ZB = "exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _eonlyZ ]\n";
const META = "meta: &a arm64-ios\n";
// The 21 required counterexamples, distinct, 13 from Audit A and 8 from Audit B, each with
// the arm64e only symbol it states, then the beside cases the brief owes with them.
const COUNTER: Array<[string, string, string]> = [
  ["a1 unclosed quoted undefineds", doc(ZB + "undefineds:\n  - targets: [ 'arm64-ios ]\n"), "_eonlyZ"],
  ["a2 unclosed double quoted", doc(ZB + 'undefineds:\n  - targets: [ "arm64-ios ]\n'), "_eonlyZ"],
  ["a3 unclosed reexported libraries", doc(ZB + "reexported-libraries:\n  - targets: [ 'arm64-ios ]\n"), "_eonlyZ"],
  ["a4 unclosed unknown section", doc(ZB + "notes:\n  - targets: [ 'arm64-ios ]\n"), "_eonlyZ"],
  ["a5 wrapped unclosed quote", doc(ZB + "undefineds:\n  - targets: [ x86_64,\n               'arm64-ios ]\n"), "_eonlyZ"],
  ["a6 unclosed quote flow section", doc(ZB + "undefineds: [ { targets: [ 'arm64-ios ] } ]\n"), "_eonlyZ"],
  ["a7 file archs unclosed quote", doc(ZB, E, "4", "'/x'", "archs: [ 'arm64 ]\n"), "_eonlyZ"],
  ["a8 alias item undefineds", doc(ZB + "undefineds:\n  - targets: [ *a ]\n", E, "4", "'/x'", META), "_eonlyZ"],
  ["a9 alias item second exports", doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _eonlyZ ]\n  - targets: [ *a ]\n    symbols: [ _u ]\n", E, "4", "'/x'", META), "_eonlyZ"],
  ["a10 alias beside arm64e", doc("exports:\n  - targets: [ arm64e-ios, *a ]\n    symbols: [ _eonlyZ ]\n", E, "4", "'/x'", META), "_eonlyZ"],
  ["a11 alias item archs", doc(ZB + "undefineds:\n  - archs: [ *a ]\n", E, "4", "'/x'", META), "_eonlyZ"],
  ["a12 alias file archs", doc(ZB, E, "4", "'/x'", META + "archs: [ *a ]\n"), "_eonlyZ"],
  ["a13 trailing junk flow mapping", doc(ZB + "undefineds:\n  - {targets: [ x86_64-ios ] junk, symbols: [ _u ]}\n"), "_eonlyZ"],
  ["b14 ambiguous plus stray", doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    symbols: [ _u ]\n    symbols: [ _v ]\n    strayjunk\n"), "_e"],
  ["b15 reexported duplicated libraries stray", doc(EB + "reexported-libraries:\n  - targets: [ x86_64 ]\n    libraries: [ '/a' ]\n    libraries: [ '/b' ]\n    strayjunk\n"), "_e"],
  ["b16 duplicated symbols second unclosed", doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    symbols: [ _u ]\n    symbols: [ _v\n"), "_e"],
  ["b17 duplicated symbols quoted key", doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    symbols: [ _u ]\n    symbols: [ _v ]\n    'notes': junk\n"), "_e"],
  ["b18 unknown duplicated symbols stray", doc(EB + "notes:\n  - targets: [ x86_64 ]\n    symbols: [ _u ]\n    symbols: [ _v ]\n    strayjunk\n"), "_e"],
  ["b19 valued section junk", doc(EB + "undefineds: junk\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n"), "_e"],
  ["b20 valued section quoted junk", doc(EB + "undefineds: 'junk'\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n"), "_e"],
  ["b21 valued section alias", doc(EB + "undefineds: *a\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n"), "_e"],
];
const BESIDE: Array<[string, string, string]> = [
  ["a13 arm64 trailing junk flow mapping", doc(ZB + "undefineds:\n  - {targets: [ arm64-ios ] junk, symbols: [ _u ]}\n"), "_eonlyZ"],
  ["a13 block form trailing junk", doc(ZB + "undefineds:\n  - targets: [ x86_64-ios ] junk\n    symbols: [ _u ]\n"), "_eonlyZ"],
  ["b14 ambiguous without stray", doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    symbols: [ _u ]\n    symbols: [ _v ]\n"), "_e"],
  ["b21 valued flow", doc(EB + "undefineds: [ ]\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n"), "_e"],
  ["b21 valued anchor", doc(EB + "undefineds: &a\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n"), "_e"],
  ["b21 valued tag", doc(EB + "undefineds: !t\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n"), "_e"],
  ["b21 valued anchor junk", doc(EB + "undefineds: &a junk\n  - targets: [ x86_64 ]\n"), "_e"],
  ["b21 valued tag junk", doc(EB + "undefineds: !t junk\n  - targets: [ x86_64 ]\n"), "_e"],
];

describe("repair30 whole accounting of every placement, block, and section", () => {
  it("executed: all 21 audit counterexamples and their beside cases, fallback 0, SDK read", () => {
    const cases: Record<string, Sdk> = {};
    for (const [name, body] of [...COUNTER, ...BESIDE]) cases[name] = one(body);
    const got = readSdks(cases);
    expect(COUNTER).toHaveLength(21);
    for (const [name, , sym] of [...COUNTER, ...BESIDE]) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].tokens, name).not.toContain(sym);
      expect(got[name].tokens, name).toEqual([]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
    // The census still prints what it saw; an unread record stands beside the listing.
    expect(got["a1 unclosed quoted undefineds"].census.join("\n")).toContain("arm64-ios");
    expect(got["a8 alias item undefineds"].census.join("\n")).toContain("*a");
  });

  it("executed: neighboring unread, unplaceable, and valued shapes stop the fallback too", () => {
    const cases: Record<string, Sdk> = {};
    const add = (name: string, body: string) => { cases[name] = one(body); };
    const und = (s: string) => doc(EB + "undefineds:\n" + s);
    add("anchor item", und("  - targets: [ &a x86_64 ]\n"));
    add("tag item", und("  - targets: [ !t x86_64 ]\n"));
    add("anchored list", doc(EB, E, "4", "'/x'", "archs: &a [ x86_64 ]\n"));
    add("alias no anchor", und("  - targets: [ *zzz ]\n"));
    add("alias reexports", doc(EB + "reexports:\n  - targets: [ *a ]\n    symbols: [ _r ]\n"));
    add("mapping item", und("  - targets: [ x86_64: y ]\n"));
    add("spaced item", und("  - targets: [ x86_64 ios ]\n"));
    add("explicit flow key", und("  - { ? targets : [ x86_64 ] }\n"));
    add("trailing junk before close", und("  - { targets: [ x86_64 ] junk }\n"));
    add("duplicated known flow mapping", und("  - { targets: [ x86_64 ], symbols: [ _u ], symbols: [ _v ] }\n"));
    add("duplicated targets flow mapping", und("  - { targets: [ x86_64 ], targets: [ x86_64 ] }\n"));
    add("stray only", und("  - targets: [ x86_64 ]\n    strayjunk\n"));
    add("stray before first dash", doc(EB + "undefineds:\n  strayjunk\n  - targets: [ x86_64 ]\n"));
    add("quoted key block", und("  - 'targets': [ x86_64 ]\n"));
    add("bare list block", und("  - [ x86_64 ]\n"));
    add("dash dash", und("  - - targets: [ x86_64 ]\n"));
    add("merge key", und("  - targets: [ x86_64 ]\n    <<: *a\n"));
    add("flow mapping junk after", und("  - { targets: [ x86_64 ] } junk\n"));
    add("flow mapping symbols junk", und("  - { targets: [ x86_64 ], symbols: [ _u ] junk }\n"));
    add("scalar sequence alias", doc(EB + "notes:\n  - *a\n"));
    add("valued junk x86 dash", doc(EB + "undefineds: junk\n  - targets: [ x86_64 ]\n"));
    add("valued flow x86 dash", doc(EB + "undefineds: [ ]\n  - targets: [ x86_64 ]\n"));
    add("plain valued key dash in block", und("  - targets: [ x86_64 ]\n    notes: junk\n      - targets: [ arm64-ios ]\n"));
    add("unclosed quote other key", doc(EB + "notes: 'unclosed\n"));
    add("unclosed symbols", und("  - targets: [ x86_64 ]\n    symbols: [ '_u ]\n"));
    const got = readSdks(cases);
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.tokens, name).toEqual([]);
      expect(r.census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: the accounting did not overreach, prose, clean blocks, scope, and strict", () => {
    const cleanDoc = doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _clean ]\n");
    const unplaceable = COUNTER[13][1];
    const valued = COUNTER[18][1];
    const strict = (place: string, rest: string) => one(doc(
      `exports:\n  - ${place}\n    symbols: [ _strict ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n` + rest));
    const unread = "undefineds:\n  - targets: [ *a ]\n";
    const ambiguous = "undefineds:\n  - targets: [ x86_64 ]\n    symbols: [ _u ]\n    symbols: [ _v ]\n";
    const stray = "undefineds:\n  - targets: [ x86_64 ]\n    strayjunk\n";
    const valuedRest = "undefineds: junk\n  - targets: [ x86_64 ]\n";
    const got = readSdks({
      comment: one(doc("# arm64-ios targets: [ arm64-ios ]\n" + EB)),
      trailingComment: one(doc("exports:\n  - targets: [ arm64e-ios ] # arm64-ios\n    symbols: [ _e ] # don't\n")),
      installProse: one(doc(EB, E, "4", "'/usr/lib/arm64-ios/libx.dylib'")),
      blockScalarDash: one(doc(EB + "notes: |\n  - targets: [ arm64-ios ]\n  - archs: [ arm64 ]\n    strayjunk\n")),
      followingBlockScalar: one(doc(EB + "notes:\n  |\n    - targets: [ arm64-ios ]\n    strayjunk\n")),
      quotedScalarDash: one(doc(EB + "notes: 'start\n  - targets: [ arm64-ios ]\n  end'\n")),
      quotedListFake: one(doc(EB, E, "4", "'/x'", "notes: '[ arm64-ios ]'\n")),
      plainMultiline: one(doc(EB + "notes: some prose arm64-ios\n  more prose targets arm64\n")),
      symbolNames: one(doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _e, arm64-ios, arm64 ]\n")),
      bareArmTargets: one(doc(EB + "undefineds:\n  - targets: [ arm64 ]\n")),
      archsArmIos: one(doc(EB + "undefineds:\n  - archs: [ arm64-ios ]\n")),
      emptyList: one(doc(EB + "undefineds:\n  - targets: [ ]\n")),
      duplicatedUnknown: one(doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    notes: a\n    notes: b\n")),
      duplicatedUnknownFlow: one(doc(EB + "undefineds:\n  - { targets: [ x86_64 ], notes: a, notes: b }\n")),
      cleanUnd: one(doc(EB + "undefineds:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _u ]\n")),
      cleanReexported: one(doc(EB + "reexported-libraries:\n  - targets: [ arm64e-ios ]\n    libraries: [ '/y' ]\n")),
      cleanSeqUnd: one(doc(EB + "undefineds:\n  - targets:\n      - arm64e-ios\n    symbols: [ _u ]\n")),
      cleanSeqReexported: one(doc(EB + "reexported-libraries:\n  - targets:\n      - arm64e-ios\n    libraries: [ '/y' ]\n")),
      cleanFlowMappingE: one(doc(EB + "undefineds:\n  - { targets: [ arm64e-ios ], symbols: [ _u ] }\n")),
      cleanFlowMappingX: one(doc(EB + "undefineds:\n  - { targets: [ x86_64 ], symbols: [ _u ] }\n")),
      cleanFlowSection: one(doc(EB + "undefineds: [ { targets: [ arm64e-ios ], symbols: [ _u ] } ]\n")),
      allowableFlagsFlow: one(doc(EB, E, "4", "'/x'", "allowable-clients: [ '/a', '/b' ]\nflags: [ flat_namespace ]\n")),
      allowableFlagsSeq: one(doc(EB, E, "4", "'/x'",
        "allowable-clients:\n  - '/usr/lib/liba.dylib'\n  - '/usr/lib/libb.dylib'\nflags:\n  - flat_namespace\n  - not_app_extension_safe\n")),
      parentUmbrella: one(doc(EB, E, "4", "'/x'", "parent-umbrella: Foo\ncurrent-version: 1.2.3\n")),
      cleanAfterUnplaceable: one(unplaceable + cleanDoc),
      unplaceableAfterClean: one(cleanDoc + unplaceable),
      cleanAfterValued: one(valued + cleanDoc),
      valuedAfterClean: one(cleanDoc + valued),
      strictTargetsUnread: strict("targets: [ arm64-ios ]", unread),
      strictTargetsAmbiguous: strict("targets: [ arm64-ios ]", ambiguous),
      strictTargetsUnplaceable: strict("targets: [ arm64-ios ]", stray),
      strictTargetsValued: strict("targets: [ arm64-ios ]", valuedRest),
      strictArchsUnread: strict("archs: [ arm64 ]", unread),
      strictArchsAmbiguous: strict("archs: [ arm64 ]", ambiguous),
      strictArchsUnplaceable: strict("archs: [ arm64 ]", stray),
      strictArchsValued: strict("archs: [ arm64 ]", valuedRest),
    });
    for (const [name, r] of Object.entries(got)) expect(r.ok, `${name}: ${r.message}`).toBe(true);
    for (const name of ["comment", "trailingComment", "installProse", "blockScalarDash",
      "followingBlockScalar", "quotedScalarDash", "quotedListFake", "plainMultiline",
      "bareArmTargets", "archsArmIos", "emptyList", "duplicatedUnknown", "duplicatedUnknownFlow",
      "cleanUnd", "cleanReexported", "cleanSeqUnd", "cleanSeqReexported", "cleanFlowMappingE",
      "cleanFlowMappingX", "cleanFlowSection", "allowableFlagsFlow", "allowableFlagsSeq",
      "parentUmbrella"]) {
      expect(got[name].tokens, name).toEqual(["_e"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    expect(got.symbolNames.tokens).toEqual(["_e", "arm64", "arm64-ios"]);
    for (const name of ["cleanAfterUnplaceable", "unplaceableAfterClean", "cleanAfterValued",
      "valuedAfterClean"]) {
      expect(got[name].tokens, name).toEqual(["_clean"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    for (const name of Object.keys(got).filter((n) => n.startsWith("strict"))) {
      expect(got[name].tokens, name).toEqual(["_strict"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: every counterexample through the whole gate, no CLEAR, and clean controls clear", () => {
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
    const clean: Array<[string, string]> = [
      ["clean flow mapping and sequences", doc(EB +
        "undefineds:\n  - { targets: [ arm64e-ios ], symbols: [ _u ] }\n", E, "4", "'/x'",
        "allowable-clients:\n  - '/usr/lib/liba.dylib'\nflags:\n  - flat_namespace\n")],
      ["block scalar dash fake", doc(EB + "notes: |\n  - targets: [ arm64-ios ]\n    strayjunk\n")],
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
