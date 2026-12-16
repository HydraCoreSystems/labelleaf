import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR29. Both repair28 audits returned NOT CLEAR for one family: fallback
// eligibility saw only the surviving parsed exports and reexports lists, so arm64 stated in
// undefineds or reexported libraries, erased by ambiguity, or stated in an unread scalar,
// block scalar, nested, or mixed placement form still let an arm64e only block load, to a full
// gate CLEAR with arm64-ios printed in the same census. Eligibility is now decided once per
// document from all gate visible evidence: parsed file level entries, parsed blocks, the parser
// info record of every block it can place in any section, and the census placement scan of that
// document. No accepted arm64 anywhere, no recorded ambiguity, no unread targets or archs key,
// comments and prose non evidence, strict arm64 whole, document scope both directions. Every
// counterexample from both audits stands below distinct, at the SDK read and through the whole
// gate. Synthetic fixtures only here; the real runner is still owed.
const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair29-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair29-sdk-')",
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
const ESB = "exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _espec ]\n";
// The 19 required counterexamples, distinct shapes, with the arm64e only symbol each states.
const COUNTER: Array<[string, string, string]> = [
  ["a1 undefineds arm64", doc(EB + "undefineds:\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n"), "_e"],
  ["a2 ambiguous arm64 export", doc("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _a ]\n    symbols: [ _b ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"), "_e"],
  ["a3 ambiguous targets", doc("exports:\n  - targets: [ arm64e-ios ]\n    targets: [ arm64-ios ]\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"), "_e"],
  ["a4 reexported libraries arm64", doc(EB + "reexported-libraries:\n  - targets: [ arm64-ios ]\n    libraries: [ '/usr/lib/libu.dylib' ]\n"), "_e"],
  ["a5 nested arm64 export", doc("exports:\n  - targets: [ [ arm64-ios ] ]\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"), "_e"],
  ["a6 mixed block sequence arm64", doc("exports:\n  - targets:\n      - arm64-ios\n      - [ x ]\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"), "_e"],
  ["a7 scalar arm64 export", doc("exports:\n  - targets: arm64-ios\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"), "_e"],
  ["b8 exact blocker 1", doc("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _common ]\n    symbols: [ _other ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _espec ]\n", E, "4", "'/usr/lib/libB.dylib'"), "_espec"],
  ["b9 duplicated targets key", doc("exports:\n  - targets: [ arm64-ios ]\n    targets: [ arm64-ios ]\n    symbols: [ _common ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _espec ]\n"), "_espec"],
  ["b10 ambiguous arm64 after", doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _espec ]\n  - targets: [ arm64-ios ]\n    symbols: [ _common ]\n    symbols: [ _other ]\n"), "_espec"],
  ["b11 ambiguous arm64 reexports", doc(ESB + "reexports:\n  - targets: [ arm64-ios ]\n    symbols: [ _common ]\n    symbols: [ _other ]\n"), "_espec"],
  ["b12 ambiguous archs arm64", doc("exports:\n  - archs: [ arm64 ]\n    symbols: [ _common ]\n    symbols: [ _other ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _espec ]\n"), "_espec"],
  ["b13 second nested arm64", doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _espec ]\n  - targets: [ [ arm64-ios ] ]\n    symbols: [ _common ]\n"), "_espec"],
  ["b14 second scalar arm64", doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _espec ]\n  - targets: arm64-ios\n    symbols: [ _common ]\n"), "_espec"],
  ["b15 block scalar arm64", doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _espec ]\n  - targets: |\n      arm64-ios\n    symbols: [ _common ]\n"), "_espec"],
  ["b16 archs scalar beside targets", doc("exports:\n  - targets: [ arm64e-ios ]\n    archs: arm64\n    symbols: [ _espec ]\n"), "_espec"],
  ["b17 archs nested beside targets", doc("exports:\n  - targets: [ arm64e-ios ]\n    archs: [ [ arm64 ] ]\n    symbols: [ _espec ]\n"), "_espec"],
  ["b18 file archs scalar", doc(ESB, "[ arm64e-ios ]", "4", "'/x'", "archs: arm64\n"), "_espec"],
  ["b19 clean arm64 undefineds", doc("undefineds:\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n" + ESB), "_espec"],
];

describe("repair29 fallback eligibility from all gate visible evidence", () => {
  it("executed: all 19 audit counterexamples load no arm64e symbol, fallback 0, at the SDK read", () => {
    const cases: Record<string, Sdk> = {};
    for (const [name, body] of COUNTER) cases[name] = one(body);
    const got = readSdks(cases);
    expect(COUNTER).toHaveLength(19);
    for (const [name, , sym] of COUNTER) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].tokens, name).not.toContain(sym);
      expect(got[name].tokens, name).toEqual([]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: neighboring unread, ambiguous, and other section shapes stop the fallback too", () => {
    const cases: Record<string, Sdk> = {};
    const add = (name: string, body: string) => { cases[name] = one(body); };
    add("und scalar simulator", doc(EB + "undefineds:\n  - targets: x86_64-ios-simulator\n    symbols: [ _u ]\n"));
    add("und nested simulator", doc(EB + "undefineds:\n  - targets: [ [ x86_64 ] ]\n    symbols: [ _u ]\n"));
    add("und mapping", doc(EB + "undefineds:\n  - targets: { a: b }\n    symbols: [ _u ]\n"));
    add("und empty value", doc(EB + "undefineds:\n  - targets:\n    symbols: [ _u ]\n"));
    add("und ambiguous no arm64", doc(EB + "undefineds:\n  - targets: [ x86_64 ]\n    symbols: [ _u ]\n    symbols: [ _v ]\n"));
    add("reexported ambiguous", doc(EB + "reexported-libraries:\n  - targets: [ arm64e-ios ]\n    targets: [ arm64e-ios ]\n    libraries: [ '/y' ]\n"));
    add("und block scalar", doc(EB + "undefineds:\n  - targets: |\n      x86_64\n    symbols: [ _u ]\n"));
    add("und archs arm64", doc(EB + "undefineds:\n  - archs: [ arm64 ]\n    symbols: [ _u ]\n"));
    add("und versioned arm64", doc(EB + "undefineds:\n  - targets: [ arm64-ios27.2 ]\n    symbols: [ _u ]\n"));
    add("und quoted arm64", doc(EB + "undefineds:\n  - targets: [ 'arm64-ios' ]\n    symbols: [ _u ]\n"));
    add("und sequence arm64", doc(EB + "undefineds:\n  - targets:\n      - arm64-ios\n    symbols: [ _u ]\n"));
    add("und wrapped arm64", doc(EB + "undefineds:\n  - targets: [ x86_64,\n               arm64-ios ]\n    symbols: [ _u ]\n"));
    add("und mixed sequence", doc(EB + "undefineds:\n  - targets:\n      - x86_64\n      - [ x ]\n    symbols: [ _u ]\n"));
    add("exp empty value", doc("exports:\n  - targets:\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"));
    add("exp mapping", doc("exports:\n  - targets: { a: b }\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"));
    add("exp nested simulator", doc("exports:\n  - targets: [ [ x86_64 ] ]\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"));
    add("exp quoted scalar", doc("exports:\n  - targets: 'x86_64'\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"));
    add("ambiguous simulator", doc("exports:\n  - targets: [ x86_64 ]\n    symbols: [ _a ]\n    symbols: [ _b ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n"));
    add("file nested archs", doc(EB, E, "4", "'/x'", "archs: [ [ x86_64 ] ]\n"));
    add("file archs empty", doc(EB, E, "4", "'/x'", "archs:\n"));
    add("flow mapping arm64", doc(EB + "notes: { targets: [ arm64-ios ] }\n"));
    add("flow mapping scalar", doc(EB + "notes: { targets: x86_64 }\n"));
    add("flow block und arm64", doc(EB + "undefineds:\n  - { targets: [ arm64-ios ], symbols: [ _u ] }\n"));
    add("explicit und", doc(EB + "undefineds:\n  - ? targets\n    : [ arm64-ios ]\n"));
    add("text after list", doc(EB + "undefineds:\n  - targets: [ x86_64 ] junk\n    symbols: [ _u ]\n"));
    add("archs empty beside", doc("exports:\n  - targets: [ arm64e-ios ]\n    archs:\n    symbols: [ _e ]\n"));
    add("alias und", doc(EB + "undefineds:\n  - targets: *a\n    symbols: [ _u ]\n"));
    const got = readSdks(cases);
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.tokens, name).toEqual([]);
      expect(r.census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: the safe side did not overreach, prose, clean sections, scope, and strict", () => {
    const cleanDoc = doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _clean ]\n");
    const got = readSdks({
      comment: one(doc("# arm64-ios targets: [ arm64-ios ]\n" + EB)),
      installProse: one(doc(EB, E, "4", "'/usr/lib/arm64-ios/libx.dylib'")),
      otherBlockScalar: one(doc("exports:\n  - targets: [ arm64e-ios ]\n    notes: |\n      targets: [ arm64-ios ]\n      archs: arm64\n    symbols: [ _e ]\n")),
      otherQuoted: one(doc("exports:\n  - targets: [ arm64e-ios ]\n    notes: 'targets: [ arm64-ios ]'\n    symbols: [ _e ]\n")),
      symbolNames: one(doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _e, arm64-ios, arm64 ]\n")),
      cleanUnd: one(doc(EB + "undefineds:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _u ]\n")),
      cleanReexported: one(doc(EB + "reexported-libraries:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    libraries: [ '/usr/lib/liby.dylib' ]\n")),
      cleanSeqUnd: one(doc(EB + "undefineds:\n  - targets:\n      - arm64e-ios\n      - arm64e.x1-ios\n    symbols: [ _u ]\n")),
      bareArmTargets: one(doc("exports:\n  - targets: [ arm64 ]\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n")),
      archsArmIos: one(doc("exports:\n  - archs: [ arm64-ios ]\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n")),
      simulatorBlock: one(doc("exports:\n  - targets: [ arm64-ios-simulator ]\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n")),
      emptyList: one(doc("exports:\n  - targets: [ ]\n    symbols: [ _a ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n")),
      allowable: one(doc(EB, E, "4", "'/x'", "allowable-clients: [ '/usr/lib/liba.dylib' ]\nflags: [ flat_namespace ]\n")),
      cleanAfterBlocked: one(COUNTER[0][1] + cleanDoc),
      blockedAfterClean: one(cleanDoc + COUNTER[0][1]),
      strictWhenUnread: one(doc("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _strict ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\nundefineds:\n  - targets: x86_64\n    symbols: [ _u ]\n")),
      strictWhenAmbiguousUnd: one(doc("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _strict ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\nundefineds:\n  - targets: [ x86_64 ]\n    symbols: [ _u ]\n    symbols: [ _v ]\n")),
      strictArchs: one(doc("exports:\n  - archs: [ arm64 ]\n    symbols: [ _strict ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e ]\n")),
    });
    for (const [name, r] of Object.entries(got)) expect(r.ok, `${name}: ${r.message}`).toBe(true);
    for (const name of ["comment", "installProse", "otherBlockScalar", "otherQuoted", "cleanUnd",
      "cleanReexported", "cleanSeqUnd", "bareArmTargets", "archsArmIos", "simulatorBlock",
      "emptyList", "allowable"]) {
      expect(got[name].tokens, name).toEqual(["_e"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    expect(got.symbolNames.tokens).toEqual(["_e", "arm64", "arm64-ios"]);
    for (const name of ["cleanAfterBlocked", "blockedAfterClean"]) {
      expect(got[name].tokens, name).toEqual(["_clean"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 1");
    }
    for (const name of ["strictWhenUnread", "strictWhenAmbiguousUnd", "strictArchs"]) {
      expect(got[name].tokens, name).toEqual(["_strict"]);
      expect(got[name].census.join("\n"), name).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: all 19 counterexamples through the whole gate, no CLEAR, fallback 0", () => {
    // Sentinels stand in strict arm64 documents, so the whole report count is the probe
    // document count: fallback 0 there means that document placed nothing by fallback.
    const strict = (sym: string) => doc(exp("arm64-ios", sym), "[ arm64-ios ]");
    const sentinels: Sdk = {
      "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
        doc("exports:\n  - targets: [ arm64-ios ]\n    objc-classes: [ NSString ]\n", "[ arm64-ios ]"),
      "usr/lib/libobjc.A.tbd": strict("_objc_msgSend"),
      "usr/lib/libSystem.B.tbd": strict("_strlen"),
      "usr/lib/swift/libswiftCore.tbd": strict("_swift_once"),
    };
    for (const [name, body, sym] of COUNTER) {
      inTemp((dir) => {
        const r = runCheck(dir, { ...sentinels, "usr/lib/libProbe.tbd": body },
          { LabelLeaf: { defined: def("_main"),
            undefined: und(...SENTINEL_REFS, [sym, "libProbe"]) } });
        expect(r.status, `${name}: ${r.text}`).toBe(1);
        expect(r.report, name).toContain("UNRESOLVED (1)");
        expect(r.report, name).toContain(sym);
        expect(r.report, name).toContain("fallback blocks placed: 0");
        expect(r.report, name).not.toContain("RESULT: CLEAR");
      });
    }
    // The same gate still clears a clean census shaped document stating its symbol.
    inTemp((dir) => {
      const r = runCheck(dir, { ...sentinels, "usr/lib/libProbe.tbd": doc(EB +
        "undefineds:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _u ]\n") },
        { LabelLeaf: { defined: def("_main"),
          undefined: und(...SENTINEL_REFS, ["_e", "libProbe"]) } });
      expect(r.status, r.text).toBe(0);
      expect(r.report.match(/^RESULT:/gm)).toHaveLength(1);
      expect(r.report).toContain("RESULT: CLEAR.");
      expect(r.report).toContain("fallback blocks placed: 1");
    });
  });
});
