import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR28. Real run 49641808266: iPhoneOS 27.2, 752 stubs, 1,291 documents,
// every document tbd-version 4 stating file level arm64e-ios and arm64e.x1-ios, only 62 stating
// arm64-ios too, Foundation, libobjc, libswiftCore, and UIKit yielding nothing, all four
// sentinels absent, fail closed, while that run compiled and linked the plain arm64 executable
// against that SDK. The rule is document scoped and exact: a tbd-version 4 document whose file
// level targets hold arm64e-ios exactly may place a block restating arm64e-ios exactly as its
// only placement key, eligibility decided once per document in repair29 from all gate visible
// evidence, no accepted arm64 anywhere, no ambiguous block, and no unread placement key.
// x1 never alone, arm64 documents strict, no allowlist or exception.
// Synthetic fixtures only here; the real runner is still owed.
const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair28-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair28-sdk-')",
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
const doc = (body: string, file = E, version = "4") =>
  `--- !tapi-tbd\ntbd-version: ${version}\ntargets: ${file}\ninstall-name: '/usr/lib/libProbe.dylib'\n${body}...\n`;
const exp = (targets: string, sym = "_probe") => `exports:\n  - targets: [ ${targets} ]\n    symbols: [ ${sym} ]\n`;

describe("repair28 arm64e document rule", () => {
  it("executed: census shaped documents load, mixed arm64 documents stay strict", () => {
    const got = readSdks({
      paired: one(doc(exp("arm64e-ios, arm64e.x1-ios"))),
      eOnly: one(doc(exp("arm64e-ios"), "[ arm64e-ios ]")),
      blockSeq: one(doc("exports:\n  - targets:\n      - arm64e-ios\n      - arm64e.x1-ios\n    symbols:\n      - _probe\n")),
      classes: one(doc("exports:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    objc-classes: [ NSString ]\n    weak-symbols: [ _w ]\n    thread-local-symbols: [ _t ]\n")),
      reexports: one(doc(exp("arm64e-ios") + "reexports:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _re ]\n")),
      umbrella: one(doc(exp("arm64e-ios", "_a")) + doc(exp("arm64-ios", "_b"), "[ arm64-ios, arm64e-ios, arm64e.x1-ios ]") +
        doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _c ]\n  - targets: [ arm64-ios ]\n    symbols: [ _d ]\n", "[ arm64-ios, arm64e-ios ]")),
      mixedFile: one(doc("exports:\n  - targets: [ arm64-ios, arm64e-ios ]\n    symbols: [ _common ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e_specific ]\n",
        "[ arm64-ios, arm64e-ios, arm64e.x1-ios ]")),
      arm64LaterBlock: one(doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _e_specific ]\n  - targets: [ arm64-ios ]\n    symbols: [ _common ]\n")),
      arm64Reexport: one(doc(exp("arm64e-ios", "_e_specific") + "reexports:\n  - targets: [ arm64-ios ]\n    symbols: [ _common ]\n")),
      arm64ArchsBlock: one(doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _e_specific ]\n  - archs: [ arm64 ]\n    symbols: [ _common ]\n")),
      versionedArm64File: one(doc(exp("arm64e-ios"), "[ arm64-ios27.2, arm64e-ios ]")),
      undefinedsOnly: one(doc("undefineds:\n  - targets: [ arm64e-ios ]\n    symbols: [ _probe ]\n")),
      unplacedBlock: one(doc("exports:\n  - symbols: [ _probe ]\n")),
    });
    for (const [n, r] of Object.entries(got)) expect(r.ok, `${n}: ${r.message}`).toBe(true);
    expect(got.paired.tokens).toEqual(["_probe"]);
    expect(got.eOnly.tokens).toEqual(["_probe"]);
    expect(got.blockSeq.tokens).toEqual(["_probe"]);
    expect(got.classes.tokens).toEqual(["_OBJC_CLASS_$_NSString", "_OBJC_METACLASS_$_NSString", "_t", "_w"]);
    expect(got.reexports.tokens).toEqual(["_probe", "_re"]);
    expect(got.umbrella.tokens).toEqual(["_a", "_b", "_d"]);
    for (const n of ["mixedFile", "arm64LaterBlock", "arm64Reexport", "arm64ArchsBlock"])
      expect(got[n].tokens, n).toEqual(["_common"]);
    for (const n of ["versionedArm64File", "undefinedsOnly", "unplacedBlock"])
      expect(got[n].tokens, n).toEqual([]);
    expect(got.paired.census.join("\n")).toContain("fallback blocks placed: 1");
    expect(got.reexports.census.join("\n")).toContain("fallback blocks placed: 2");
    expect(got.mixedFile.census.join("\n")).toContain("fallback blocks placed: 0");
  });

  it("executed: x1 alone, wrong platforms, architectures, versions, and spellings load nothing", () => {
    const cases: Record<string, Sdk> = {};
    const bad = ["arm64e.x1-ios", "arm64e-ios27.2", "arm64e-ios27", "arm64e-ios-simulator",
      "arm64-ios-simulator", "x86_64-ios-simulator", "arm64e-macos", "arm64-macos",
      "arm64e-maccatalyst", "arm64-maccatalyst", "arm64-watchos", "arm64_32-watchos",
      "arm64-tvos", "arm64e-tvos", "x86_64-ios", "armv7-ios", "armv7s-ios", "arm64e",
      "ARM64E-IOS", "arm64e-iOS", "arm64e-ios13.1-macabi", "arm64e.x1-ios27.2"];
    for (const [i, t] of bad.entries()) cases[`bad${i}`] = one(doc(exp(t)));
    cases.x1File = one(doc(exp("arm64e.x1-ios"), "[ arm64e.x1-ios ]"));
    cases.noFileE = one("--- !tapi-tbd\ntbd-version: 4\ninstall-name: '/x'\n" + exp("arm64e-ios") + "...\n");
    cases.simFile = one(doc(exp("arm64e-ios"), "[ arm64-ios-simulator ]"));
    cases.v3 = one(doc(exp("arm64e-ios"), E, "3"));
    cases.noVersion = one(`--- !tapi-tbd\ntargets: ${E}\n` + exp("arm64e-ios") + "...\n");
    cases.archsE = one(doc("exports:\n  - archs: [ arm64e ]\n    symbols: [ _probe ]\n"));
    cases.bothKeys = one(doc("exports:\n  - targets: [ arm64e-ios ]\n    archs: [ arm64e ]\n    symbols: [ _probe ]\n"));
    cases.commentedE = one(doc("exports:\n  - targets: [ arm64e.x1-ios ] # arm64e-ios\n    symbols: [ _probe ]\n"));
    cases.quotedFake = one(doc("exports:\n  - targets: [ 'arm64e-ios extra' ]\n    symbols: [ _probe ]\n"));
    cases.ambiguous = one(doc("exports:\n  - targets: [ arm64e-ios ]\n    symbols: [ _probe ]\n    symbols: [ _other ]\n"));
    const got = readSdks(cases);
    for (const [n, r] of Object.entries(got)) {
      expect(r.ok, `${n}: ${r.message}`).toBe(true);
      expect(r.tokens, n).toEqual([]);
      expect(r.census.join("\n"), n).toContain("fallback blocks placed: 0");
    }
  });

  it("executed: census exact on a census shaped SDK", () => {
    const sdk: Sdk = {
      "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
        doc("exports:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    objc-classes: [ NSString ]\n"),
      "usr/lib/libobjc.A.tbd": doc(exp("arm64e-ios, arm64e.x1-ios", "_objc_msgSend")),
      "usr/lib/libSystem.B.tbd": doc(exp("arm64e-ios, arm64e.x1-ios", "_strlen")) +
        doc("exports:\n  - targets: [ arm64-ios, arm64e-ios ]\n    symbols: [ _mixed ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _e_specific ]\n",
          "[ arm64-ios, arm64e-ios, arm64e.x1-ios ]"),
      "usr/lib/swift/libswiftCore.tbd": doc(exp("arm64e-ios, arm64e.x1-ios", "_swift_once") +
        "reexports:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    symbols: [ _re ]\n"),
    };
    const r = readSdks({ sdk }).sdk;
    expect(r.ok, r.message).toBe(true);
    expect(r.tokens).toEqual(["_OBJC_CLASS_$_NSString", "_OBJC_METACLASS_$_NSString",
      "_mixed", "_objc_msgSend", "_re", "_strlen", "_swift_once"]);
    const text = r.census.join("\n");
    expect(text).toContain("stubs read whole: 4; documents read: 5");
    expect(text).toContain("file level placement entries, every distinct targets and archs entry: arm64e-ios x5, arm64e.x1-ios x5, arm64-ios x1");
    expect(text).toContain("fallback blocks placed: 5");
    expect(text).toContain("blocks: exports 6 read, 5 placed, 1 unplaced; reexports 1 read, 1 placed, 0 unplaced");
    expect(text).toContain("sentinel symbols in the loaded set: _objc_msgSend yes, _strlen yes, _swift_once yes, _OBJC_CLASS_$_NSString yes");
  });

  it("executed: full gate clears only stated symbols, missing sentinel and app symbols fail", () => {
    const sdk = (drop = ""): Sdk => {
      const all: Sdk = {
        "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
          doc("exports:\n  - targets: [ arm64e-ios, arm64e.x1-ios ]\n    objc-classes: [ NSString ]\n"),
        "usr/lib/libobjc.A.tbd": doc(exp("arm64e-ios, arm64e.x1-ios", "_objc_msgSend")),
        "usr/lib/libSystem.B.tbd": doc(exp("arm64e-ios, arm64e.x1-ios", "_strlen, _system_thing")),
        "usr/lib/swift/libswiftCore.tbd": doc(exp("arm64e-ios, arm64e.x1-ios", "_swift_once")),
        "usr/lib/libX1.tbd": doc(exp("arm64e.x1-ios", "_x1_only")),
        "usr/lib/libSim.tbd": doc(exp("arm64-ios-simulator", "_sim_only"), "[ arm64-ios-simulator ]"),
      };
      if (drop) delete all[drop];
      return all;
    };
    inTemp((dir) => {
      const r = runCheck(dir, sdk(), { LabelLeaf: { defined: def("_main"),
        undefined: und(...SENTINEL_REFS, ["_system_thing", "libSystem"]) },
        React: { defined: def("_react_thing"), undefined: und(["_strlen", "libSystem"]) } });
      expect(r.status, r.text).toBe(0);
      expect(r.report.match(/^RESULT:/gm)).toHaveLength(1);
      expect(r.report).toContain("RESULT: CLEAR.");
      expect(r.report).toContain("fallback blocks placed: 4");
    });
    inTemp((dir) => {
      const r = runCheck(dir, sdk("usr/lib/swift/libswiftCore.tbd"),
        { LabelLeaf: { defined: def("_main"), undefined: und(["_strlen", "libSystem"]) } });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("SDK parser failure");
      expect(r.report).toContain("_swift_once");
      expect(r.report).not.toContain("RESULT: CLEAR");
    });
    inTemp((dir) => {
      const r = runCheck(dir, sdk(), { LabelLeaf: { defined: def("_main"),
        undefined: und(...SENTINEL_REFS, ["_x1_only", "libX1"], ["_sim_only", "libSim"],
          ["_missing_system", "libSystem"], ["_missing_shipped", "React"]) },
        React: { defined: def("_react_thing"), undefined: und(["_strlen", "libSystem"]) } });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("UNRESOLVED (4)");
      for (const s of ["_x1_only", "_sim_only", "_missing_system", "_missing_shipped"])
        expect(r.report).toContain(s);
      expect(r.report).not.toContain("RESULT: CLEAR");
    });
  });
});
