import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR20. Both blind repair19 audits found no false CLEAR path and
// blocked on census and sentinel evidence, four families: a YAML block sequence at the key
// column was refused with no census line naming it; the census capped placement listings at
// 40 distinct and read no placement from undefineds, reexported libraries, or mixed and
// nested lists; a partial census mixed the refused stub's counts into counts said to cover
// only whole stubs; and an empty or zero yield SDK failed under older generic words, not the
// sentinel SDK parser failure. This repair fixes only those four, machinery only, and these
// tests execute each audit counterexample shape plus fresh variants and controls. Synthetic
// fixtures only: no runner, real SDK, real IPA, archive, or upload is proved here.

const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair20-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair20-sdk-')",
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
const fileLine = (r: Read) => placement(r)[0] ?? "";

/** The four sentinel stubs, every known list a block sequence at the key column. */
function keyColumnSdk(): Sdk {
  const stub = (body: string) =>
    "--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios, arm64e-ios ]\n" +
    `exports:\n  - targets:\n    - arm64-ios27.2\n    - arm64e-ios\n${body}...\n`;
  return {
    "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
      stub("    objc-classes:\n    - NSString\n    - NSURL\n"),
    "usr/lib/libobjc.A.tbd": stub("    symbols:\n    - _objc_msgSend\n    - _objc_retain\n"),
    "usr/lib/libSystem.B.tbd": stub("    symbols:\n    - _strlen\n    weak-symbols:\n    - _memcpy\n"),
    "usr/lib/swift/libswiftCore.tbd": stub("    symbols:\n    - _swift_once\n    - '_$sSSN'\n"),
  };
}

describe("a block sequence at the key column, read strict and named in the census", () => {
  it("executed: the Audit B spelling and its fresh variants load exactly what they place", () => {
    const got = readSdks({
      auditB: one(v4("exports:\n  - targets: [ arm64-ios ]\n    symbols:\n    - _P\n")),
      targetsToo: one(v4("exports:\n  - targets:\n    - arm64-ios27.2\n    symbols:\n    - _P\n    - '_Q'\n    weak-symbols: [ _W ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _E ]\n")),
      dashAlone: one(v4("exports:\n  -\n    targets:\n    - arm64-ios\n    objc-classes:\n    - NSString\n")),
      dashAtZero: one(v4("exports:\n- targets:\n  - arm64-ios\n  symbols:\n  - _P\n")),
      archs: one("archs: [ arm64 ]\nexports:\n  - archs:\n    - arm64\n    symbols:\n    - _P\n"),
      bothKeys: one(v4("exports:\n  - targets:\n    - arm64-ios\n    archs:\n    - arm64\n    symbols:\n    - _P\n")),
      reexports: one(v4("reexports:\n  - targets:\n    - arm64-ios\n    symbols:\n    - _P\n")),
      unknownKey: one(v4("exports:\n  - targets: [ arm64-ios ]\n    metadata:\n    - _hidden\n    symbols: [ _P ]\n")),
      nextBlock: one(v4("exports:\n  - targets: [ arm64-ios ]\n    symbols:\n    - _P\n  - targets: [ arm64-ios ]\n    symbols: [ _Q ]\n")),
      ivarsAndTypes: one(v4("exports:\n  - targets: [ arm64-ios ]\n    objc-ivars:\n    - NSString._length\n    objc-eh-types:\n    - NSException\n")),
    });
    expect(got.auditB.tokens, got.auditB.message).toEqual(["_P"]);
    expect(got.auditB.census.join("\n")).toContain("block sequence at the key column x1");
    expect(got.targetsToo.tokens).toEqual(["_P", "_Q", "_W"]);
    expect(got.targetsToo.census.join("\n")).toContain("block sequence at the key column x2");
    expect(got.dashAlone.tokens).toEqual(["_OBJC_CLASS_$_NSString", "_OBJC_METACLASS_$_NSString"]);
    for (const name of ["dashAtZero", "archs", "bothKeys", "reexports", "unknownKey"]) {
      expect(got[name].tokens, `${name}: ${got[name].message}`).toEqual(["_P"]);
    }
    expect(got.nextBlock.tokens).toEqual(["_P", "_Q"]);
    expect(got.ivarsAndTypes.tokens).toEqual(["_OBJC_EHTYPE_$_NSException", "_OBJC_IVAR_$_NSString._length"]);
  });

  it("executed: key column lists keep every flow rule, nothing shapes and refusals alike", () => {
    const placed = (body: string) => one(v4(`exports:\n  - targets: [ arm64-ios ]\n${body}`));
    const nothing = readSdks({
      simulator: one(v4("exports:\n  - targets:\n    - arm64-ios-simulator\n    symbols:\n    - _P\n")),
      arm64e: one(v4("exports:\n  - targets:\n    - arm64e-ios27.2\n    symbols:\n    - _P\n")),
      oneKeyFails: one(v4("exports:\n  - targets:\n    - arm64-ios\n    archs:\n    - x86_64\n    symbols:\n    - _P\n")),
      nestedItem: placed("    symbols:\n    - _P\n    - [ _X ]\n"),
      mappingItem: placed("    symbols:\n    - name: _P\n"),
      emptyItem: placed("    symbols:\n    -\n    - _P\n"),
      spacedItem: placed("    symbols:\n    - _P extra\n"),
      commaItem: placed("    symbols:\n    - _P,_Q\n"),
      runOn: placed("    symbols:\n    - _P\n      _Q\n"),
      deeperDash: placed("    symbols:\n    - _P\n      - _Q\n"),
      afterQuote: placed("    symbols:\n    - '_P' extra\n"),
      duplicated: placed("    symbols:\n    - _P\n    symbols: [ _Q ]\n"),
      duplicatedTargets: one(v4("exports:\n  - targets:\n    - arm64-ios\n    targets: [ arm64-ios ]\n    symbols: [ _P ]\n")),
      commented: placed("    symbols:\n    # - _P\n    weak-symbols: [ ]\n"),
      undefineds: one(v4("undefineds:\n  - targets:\n    - arm64-ios\n    symbols:\n    - _P\n")),
      unplaced: one(v4("exports:\n  - symbols:\n    - _P\n")),
    });
    for (const [name, r] of Object.entries(nothing)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.tokens, name).toEqual([]);
    }
    expect(nothing.nestedItem.census.join("\n"))
      .toContain("block sequence at the key column, nested or mixed, contributed nothing x1");
    const refused = readSdks({
      anchor: placed("    symbols:\n    - &a _P\n"),
      alias: placed("    symbols:\n    - *a\n"),
      tag: placed("    symbols:\n    - !str _P\n"),
      unclosed: placed("    symbols:\n    - '_P\n"),
      tabbed: placed("    symbols:\n    \t- _P\n"),
      shallowerItem: placed("    symbols:\n    - _P\n   - _Q\n"),
      dashAfterValue: placed("    symbols: [ _P ]\n    - _Q\n"),
      strayAtColumn: placed("    symbols:\n    - _P\n    junk\n"),
    });
    for (const [name, r] of Object.entries(refused)) {
      expect(r.ok, name).toBe(false);
      expect(r.message, name).toContain("FAIL CLOSED");
    }
  });

  it("executed: a key column SDK clears end to end, and real missing symbols still fail", () => {
    inTemp((dir) => {
      const r = runCheck(dir, keyColumnSdk(), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("block sequence at the key column");
      expect(r.report.indexOf("SDK stub census")).toBeLessThan(r.report.indexOf("RESULT: CLEAR."));
    });
    inTemp((dir) => {
      const r = runCheck(dir, keyColumnSdk(), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS, ["_fooMissing", "Foo"], ["_systemMissing", "libSystem"]) },
        Foo: { defined: def("_fooFunc", "_systemMissing"), undefined: und(["_strlen", "libSystem"]) },
      });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("UNRESOLVED (2)");
      expect(r.report).toContain("_fooMissing");
      expect(r.report).toContain("_systemMissing");
      expect(r.report).not.toContain("RESULT: CLEAR");
    });
  });
});

describe("every distinct placement entry, no cap, every section", () => {
  it("executed: 61 versioned, 55 clean, and 120 file level entries all print with counts", () => {
    const versioned = Array.from({ length: 61 }, (_, i) => `arm64-ios${i + 1}.0`);
    const clean = Array.from({ length: 55 }, (_, i) => `zz${String(i).padStart(2, "0")}-ios`);
    const file = Array.from({ length: 120 }, (_, i) => `file${i}-ios`);
    const got = readSdks({
      auditA: one(v4("exports:\n" + versioned.map((t, i) => `  - targets: [ ${t} ]\n    symbols: [ _s${i} ]\n`).join(""))),
      auditB: one(v4("exports:\n" + clean.map((t, i) => `  - targets: [ ${t} ]\n    symbols: [ _s${i} ]\n`).join(""))),
      wide: one(v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _P ]\n", `[ ${file.join(", ")} ]`)),
    });
    for (const t of versioned) expect(blockLine(got.auditA), t).toContain(`${t} x1`);
    for (const t of clean) expect(blockLine(got.auditB), t).toContain(`${t} x1`);
    expect(blockLine(got.auditB)).toContain("zz54-ios x1");
    for (const t of file) expect(fileLine(got.wide), t).toContain(`${t} x1`);
    for (const r of Object.values(got)) {
      for (const line of placement(r)) expect(line).not.toContain("more distinct");
    }
  });

  it("executed: undefineds, reexported, other sections, mixed, nested, and duplicated lists", () => {
    const got = readSdks({
      all: one(v4(
        "reexported-libraries:\n  - targets: [ zzz-reexp-lib ]\n    libraries: [ '/y' ]\n" +
        "allowable-clients:\n  - targets: [ zzz-clients ]\n    clients: [ x ]\n" +
        "exports:\n  - targets: [ arm64-ios, [ zzz-nested, zzz-deep ], {k: zzz-map} ]\n    symbols: [ _P ]\n" +
        "  - targets:\n      - arm64-ios\n      - [ zzz-mixed ]\n      - zzz spaced\n    symbols: [ _Q ]\n" +
        "  - targets: [ zzz-one, zzz-one ]\n    targets:\n    - zzz-two\n    symbols: [ _R ]\n" +
        "reexports:\n  - archs: [ [ zzz-reexport-arch ] ]\n    symbols: [ _S ]\n" +
        "undefineds:\n  - targets: [ zzz-undef ]\n    symbols: [ _U ]\n" +
        "  - archs:\n    - zzz-undef-arch\n    symbols: [ _U2 ]\n" +
        "  - { targets: [ zzz-flowmap ], symbols: [ _U3 ] }\n")),
      variants: one(v4(
        "exports:\n  - targets: [ arm64-ios,\n               [ zzz-wrapped ] ]\n    symbols: [ _P ]\n" +
        "  - targets:\n      -\n        - zzz-deepdash\n      - - zzz-sameline\n    symbols: [ _Q ]\n" +
        "  - targets: [ arm64-ios ]\n    metadata:\n      targets: [ zzz-nested-key ]\n    symbols: [ _R ]\n" +
        `  - targets: [ ${"z".repeat(150)} ]\n    symbols: [ _S ]\n`)),
      fileForms: {
        "usr/lib/a.tbd": "--- !tapi-tbd\ntbd-version: 4\ntargets:\n- arm64-ios\n- zzz-file-keycol\ninstall-name: '/x'\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ _P ]\n...\n",
        "usr/lib/b.tbd": v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _Q ]\n", "[ arm64-ios, [ zzz-file-nested ] ]"),
      },
      noBody: one(v4(
        "exports:\n  - targets: [ arm64-ios ]\n    note: |\n      targets: [ zzz-blockscalar ]\n" +
        "    other: 'targets: [ zzz-quoted ]'\n    # targets: [ zzz-comment ]\n    symbols: [ _body_only ]\n")),
    });
    expect(got.all.ok, got.all.message).toBe(true);
    expect(got.all.tokens).toEqual([]);
    for (const t of ["zzz-reexp-lib x1", "zzz-clients x1", "zzz-nested x1", "zzz-deep x1", "zzz-map",
      "zzz-mixed x1", "zzz spaced", "zzz-one x2", "zzz-two x1", "zzz-reexport-arch x1",
      "zzz-undef x1", "zzz-undef-arch x1", "zzz-flowmap x1", "arm64-ios x2"]) {
      expect(blockLine(got.all), t).toContain(t);
    }
    for (const t of ["zzz-wrapped x1", "zzz-deepdash x1", "zzz-sameline x1", "zzz-nested-key x1",
      `${"z".repeat(150)} x1`]) {
      expect(blockLine(got.variants), t).toContain(t);
    }
    expect(fileLine(got.fileForms)).toContain("zzz-file-keycol x1");
    expect(fileLine(got.fileForms)).toContain("zzz-file-nested x1");
    expect(got.noBody.tokens).toEqual(["_body_only"]);
    for (const t of ["zzz-blockscalar", "zzz-quoted", "zzz-comment", "_body_only"]) {
      expect(got.noBody.census.join("\n"), t).not.toContain(t);
    }
  });
});

describe("a partial census counts one honest basis", () => {
  const whole: Sdk = { "usr/lib/a.tbd": v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _P ]\n") };
  const stops: Record<string, string> = {
    auditAAnchor: v4("exports:\n  - targets: [ unique-current-target ]\n    symbols: [ _X ]\n  - targets: [ arm64-ios ]\n    symbols:\n      - &a _Y\n"),
    auditBRefusal: v4("exports:\n  - targets: [ zzz-current ]\n    symbols: [ _X ]\n  - targets: [ arm64-ios ]\n    symbols: [ _Y ]\n    junk\n"),
    json: '{ "tbd-version": 5 }\n',
    version5: "--- !tapi-tbd\ntbd-version: 5\ntargets: [ zzz-current ]\nexports:\n  - targets: [ zzz-current ]\n    symbols: [ _X ]\n...\n",
    topTwice: v4("exports:\n  - targets: [ zzz-current ]\n    symbols: [ _X ]\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ _Y ]\n"),
    keyColumnAnchor: v4("exports:\n  - targets:\n    - zzz-current\n    symbols:\n    - &a _X\n"),
  };
  it("executed: every refusal rolls the current stub back to the whole stubs before it", () => {
    const cases: Record<string, Sdk> = { whole };
    for (const [name, body] of Object.entries(stops)) {
      cases[name] = { ...whole, "usr/lib/b.tbd": body };
    }
    const got = readSdks(cases);
    // The whole census minus its head, its loaded wording, and the sentinel symbols line is
    // the exact partial census owed: one basis, every count.
    const owed = got.whole.census.slice(1, -1)
      .map((l) => l.replace("exported symbols loaded:", "exported symbols loaded before the stop:"));
    for (const name of Object.keys(stops)) {
      expect(got[name].ok, name).toBe(false);
      expect(got[name].census[0], name).toContain(
        "SDK stub census, partial: the stub read stopped at usr/lib/b.tbd, see below; the counts cover the 1 stubs read whole before it.");
      expect(got[name].census.slice(1), name).toEqual(owed);
      expect(got[name].census.join("\n"), name).not.toContain("zzz-current");
      expect(got[name].census.join("\n"), name).not.toContain("unique-current-target");
    }
  });

  it("executed: a refusal in the first stub leaves an empty census, named", () => {
    const got = readSdks({ first: { "usr/lib/b.tbd": stops.auditBRefusal } }).first;
    expect(got.ok).toBe(false);
    expect(got.census[0]).toContain("the counts cover the 0 stubs read whole before it.");
    expect(got.census.join("\n")).toContain("stubs read whole: 0; documents read: 0");
    expect(got.census.join("\n")).not.toContain("zzz-current");
  });
});

describe("an empty or zero yield SDK is the sentinel parser failure", () => {
  it("executed: no stubs, simulator only, unplaced only, and empty stubs, end to end", () => {
    const sdks: Record<string, Sdk> = {
      empty: {},
      simulatorOnly: one(v4("exports:\n  - targets: [ arm64-ios-simulator ]\n    symbols: [ _strlen ]\n", "[ arm64-ios-simulator ]")),
      unplacedOnly: one(v4("exports:\n  - symbols:\n    - _strlen\n")),
      noExports: one(v4("")),
      undefinedsOnly: one(v4("undefineds:\n  - targets: [ arm64-ios ]\n    symbols: [ _strlen ]\n")),
    };
    for (const [name, sdk] of Object.entries(sdks)) {
      inTemp((dir) => {
        const r = runCheck(dir, sdk, {
          LabelLeaf: { defined: def("_main", "_objc_msgSend", "_strlen", "_swift_once"),
            undefined: und(...SENTINEL_REFS) },
        });
        expect(r.status, `${name}: ${r.text}`).toBe(1);
        expect(r.report, name).toContain("SDK stub census, read before any verdict");
        expect(r.report, name).toContain("SDK parser failure, not an app symbol verdict: 0 exported symbols were loaded");
        expect(r.report, name).toContain(
          "the sentinel symbols _objc_msgSend, _strlen, _swift_once, _OBJC_CLASS_$_NSString are not among them.");
        expect(r.report, name).toContain("The stub census above names what it read. No app symbol was resolved");
        expect(r.report, name).not.toContain("UNRESOLVED");
        expect(r.report, name).not.toContain("RESULT: CLEAR");
        expect(r.report, name).toContain(name === "empty"
          ? "The SDK holds no text stubs." : "The stubs yielded no exported symbols.");
      });
    }
  });

  it("executed: a normal clear still passes and one missing sentinel still stops by name", () => {
    inTemp((dir) => {
      const r = runCheck(dir, keyColumnSdk(), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("RESULT: CLEAR.");
      expect(r.report).not.toContain("SDK parser failure");
    });
    inTemp((dir) => {
      const sdk = keyColumnSdk();
      sdk["usr/lib/libSystem.B.tbd"] = sdk["usr/lib/libSystem.B.tbd"].replace("    - _strlen\n", "");
      const r = runCheck(dir, sdk, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) } });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("SDK parser failure");
      expect(r.report).toContain("the sentinel symbols _strlen are not among them.");
      expect(r.report).not.toContain("UNRESOLVED");
    });
  });
});
