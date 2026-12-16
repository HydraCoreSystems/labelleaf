import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR19. Run 49543634318 archived, exported, and reached the symbol gate,
// which ran fast and complete and failed UNRESOLVED (5485), every entry a system library
// symbol, because the SDK stub parser loaded 9,921 exported symbols from 752 real iPhoneOS 27.2
// stubs and missed _objc_msgSend, _strlen, _swift_once, _OBJC_CLASS_$_NSString, and thousands
// like them. It printed no census, so which stub shape it missed is not in evidence, and this
// repair guesses none. It adds three things: a stub census in the report before any verdict;
// a sentinel self test that stops a parser miss as an SDK parser failure naming the census,
// never as thousands of unresolved app symbols and never as a pass; and two strict parser
// shapes, a versioned arm64-ios placement carrying only a numeric version and block sequence
// lists, each under the flow list rules. File level placement is still never inherited, by
// tapi's own reader. Synthetic fixtures only: no runner, real SDK, real IPA, archive, or upload
// is proved here, and no real Xcode 27.2 stub shape is claimed.

const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
const workflow = readFileSync(join(ROOT, ".github", "workflows", "ios-build.yml"), "utf8");
const wlines = workflow.split("\n");
function step(title: string): string {
  const start = wlines.findIndex((l) => l.trim() === `- name: ${title}`);
  expect(start, `no step named ${title}`).toBeGreaterThan(-1);
  let end = wlines.length;
  for (let i = start + 1; i < wlines.length; i++) {
    if (/^      - name: /.test(wlines[i])) { end = i; break; }
  }
  return wlines.slice(start, end).join("\n");
}
function runStep(title: string, cwd: string, env: Record<string, string>) {
  const body = step(title).split("\n");
  const start = body.findIndex((l) => l.trim() === "run: |");
  const out: string[] = [];
  for (const line of body.slice(start + 1)) {
    if (line.trim() === "") { out.push(""); continue; }
    if (!line.startsWith("          ")) break;
    out.push(line.slice(10));
  }
  const r = spawnSync("bash", ["-c", out.join("\n")], {
    cwd, encoding: "utf8", timeout: 60_000, env: { ...process.env, ...env },
  });
  return { status: r.status, text: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair19-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair19-sdk-')",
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

// The classic tapi shape, every repair18 feature in one SDK: umbrella documents, wrapped flow
// lists, quoted Swift and $ld$ entries, a doubled quote, classes, ivars, exception types, weak
// and thread local symbols, reexports, an older archs document, comments, and blocks for
// arm64e, armv7, simulators, Mac Catalyst, x86_64, and undefineds that must load nothing.
const CLASSIC: Sdk = {
  "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
    "--- !tapi-tbd\ntbd-version:     4\ntargets:         [ armv7-ios, armv7s-ios, arm64-ios, arm64e-ios ]\ninstall-name:    '/System/Library/Frameworks/Foundation.framework/Foundation'\ncurrent-version: 1953.255\nreexported-libraries:\n  - targets:         [ arm64-ios, arm64e-ios ]\n    libraries:       [ '/usr/lib/libobjc.A.dylib' ]\nexports: # the section, with a trailing comment\n  - targets:         [ arm64-ios, arm64e-ios ]\n    symbols:         [ _NSLog, _NSStringFromClass, '$ld$previous$/usr/lib/libfoo.dylib$$1$13.0$14.0$_NSOld$',\n                       '_$s10Foundation3URLVMa', '_$s10Foundation3URLVMn', _NSFoundationVersionNumber,\n                       '_it''s' ]\n    objc-classes:    [ NSString, NSArray, NSURL ]\n    objc-ivars:      [ NSString._length ]\n    objc-eh-types:   [ NSException ]\n    weak-symbols:    [ _NSWeakThing ]\n    thread-local-symbols: [ _NSThreadLocalThing ]\n  - targets:         [ arm64e-ios ]\n    symbols:         [ _arm64e_only ]\n  - targets:         [ armv7-ios, armv7s-ios ]\n    symbols:         [ _armv7_only ]\n    # symbols: [ _commented_out ]\nundefineds:\n  - targets:         [ arm64-ios ]\n    symbols:         [ _undefined_only ]\n...\n",
  "usr/lib/libSystem.B.tbd":
    "--- !tapi-tbd\ntbd-version:     4\ntargets:         [ arm64-ios, arm64e-ios ]\ninstall-name:    '/usr/lib/libSystem.B.dylib'\nexports:\n  - targets:         [ arm64-ios, arm64e-ios ]\n    symbols:         [ _libSystem_init ]\n--- !tapi-tbd\ntbd-version:     4\ntargets:         [ arm64-ios, arm64e-ios ]\ninstall-name:    '/usr/lib/system/libsystem_c.dylib'\nexports:\n  - targets:         [ arm64-ios, arm64e-ios ]\n    symbols:         [ _strlen, _memcpy, _printf,\n                       _tan, _tanf ]\n  - targets:         [ arm64-ios-simulator, x86_64-ios-simulator ]\n    symbols:         [ _simulator_only ]\nreexports:\n  - targets:         [ arm64-ios ]\n    symbols:         [ _reexported_thing ]\n...\n",
  "usr/lib/libobjc.A.tbd":
    "---\narchs:           [ arm64, arm64e ]\nplatform:        ios\ninstall-name:    /usr/lib/libobjc.A.dylib\nexports:\n  - archs:           [ arm64, arm64e ]\n    symbols:         [ _objc_msgSend, _objc_retain, _objc_release ]\n    objc-classes:    [ NSObject ]\n  - archs:           [ x86_64 ]\n    symbols:         [ _x86_only ]\n...\n",
  "usr/lib/swift/libswiftCore.tbd":
    "--- !tapi-tbd\ntbd-version:     4\ntargets:         [ arm64-ios, arm64e-ios ]\ninstall-name:    '/usr/lib/swift/libswiftCore.dylib'\nexports:\n  - targets:         [ arm64-ios, arm64e-ios ]\n    symbols:         [ _swift_once, _swift_retain, _swift_release, '_$sSSN', '_$sSiN' ]\n  - targets:         [ arm64-maccatalyst ]\n    symbols:         [ _catalyst_only ]\n...\n",
};
// What repair18 itself loaded from CLASSIC, computed at the desk by running the landed
// repair18 sdk_tokens, 7e8a4dda2a7bcd3c4c7d5d816694ed5f1c156889, on these exact bytes.
const CLASSIC_REPAIR18: string[] = [
  "$ld$previous$/usr/lib/libfoo.dylib$$1$13.0$14.0$_NSOld$",
  "_$s10Foundation3URLVMa",
  "_$s10Foundation3URLVMn",
  "_$sSSN",
  "_$sSiN",
  "_NSFoundationVersionNumber",
  "_NSLog",
  "_NSStringFromClass",
  "_NSThreadLocalThing",
  "_NSWeakThing",
  "_OBJC_CLASS_$_NSArray",
  "_OBJC_CLASS_$_NSObject",
  "_OBJC_CLASS_$_NSString",
  "_OBJC_CLASS_$_NSURL",
  "_OBJC_EHTYPE_$_NSException",
  "_OBJC_IVAR_$_NSString._length",
  "_OBJC_METACLASS_$_NSArray",
  "_OBJC_METACLASS_$_NSObject",
  "_OBJC_METACLASS_$_NSString",
  "_OBJC_METACLASS_$_NSURL",
  "_it's",
  "_libSystem_init",
  "_memcpy",
  "_objc_msgSend",
  "_objc_release",
  "_objc_retain",
  "_printf",
  "_reexported_thing",
  "_strlen",
  "_swift_once",
  "_swift_release",
  "_swift_retain",
  "_tan",
  "_tanf",
];
const CLASSIC_REPAIR18_SHA = "58298180f16b82e832f7cf2606120a5f713f0aaead4373c37e7d305a3f35bb7c";

/** The four sentinel stubs where a real SDK keeps them, each list in the given shape. */
function sentinelSdk(place: string, list: (key: string, items: string[]) => string): Sdk {
  const stub = (install: string, body: string) =>
    `--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios, arm64e-ios ]\ninstall-name: '${install}'\n` +
    `exports:\n  - ${list("targets", place.split(", "))}${body}...\n`;
  return {
    "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
      stub("/System/Library/Frameworks/Foundation.framework/Foundation", "    " + list("objc-classes", ["NSString", "NSURL"])),
    "usr/lib/libobjc.A.tbd": stub("/usr/lib/libobjc.A.dylib", "    " + list("symbols", ["_objc_msgSend", "_objc_retain"])),
    "usr/lib/libSystem.B.tbd": stub("/usr/lib/system/libsystem_c.dylib", "    " + list("symbols", ["_strlen", "_memcpy"])),
    "usr/lib/swift/libswiftCore.tbd": stub("/usr/lib/swift/libswiftCore.dylib", "    " + list("symbols", ["_swift_once", "'_$sSSN'"])),
  };
}
const flowList = (key: string, items: string[]) => `${key}: [ ${items.join(", ")} ]\n`;
const blockList = (key: string, items: string[]) => `${key}:\n${items.map((i) => `      - ${i}\n`).join("")}`;

describe("the classic shape still parses byte for byte in result", () => {
  it("executed: the classic SDK loads exactly the token list repair18 loaded", () => {
    const got = readSdks({ classic: CLASSIC }).classic;
    expect(got.ok, got.message).toBe(true);
    expect(got.tokens).toEqual(CLASSIC_REPAIR18);
    expect(sha((got.tokens ?? []).join("\n"))).toBe(CLASSIC_REPAIR18_SHA);
    for (const excluded of ["_arm64e_only", "_armv7_only", "_simulator_only", "_catalyst_only", "_x86_only",
      "_undefined_only", "_commented_out"]) {
      expect(got.tokens, excluded).not.toContain(excluded);
    }
  });

  it("executed: the classic SDK clears the four sentinels end to end, census first", () => {
    inTemp((dir) => {
      const r = runCheck(dir, CLASSIC, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) } });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("SDK exported symbols loaded: 34");
      expect(r.report.indexOf("SDK stub census")).toBeGreaterThan(-1);
      expect(r.report.indexOf("SDK stub census")).toBeLessThan(r.report.indexOf("RESULT: CLEAR."));
      expect(r.report).toContain("sentinel symbols in the loaded set: _objc_msgSend yes, _strlen yes, _swift_once yes, _OBJC_CLASS_$_NSString yes");
    });
  });
});

describe("versioned placement and block sequence lists, each strict, each loads the sentinels", () => {
  const shapes: Record<string, Sdk> = {
    versionedFlow: sentinelSdk("arm64-ios27.2, arm64e-ios27.2", flowList),
    versionedOnePart: sentinelSdk("arm64-ios27", flowList),
    versionedThreeParts: sentinelSdk("arm64-ios27.2.1", flowList),
    blockSequence: sentinelSdk("arm64-ios, arm64e-ios", blockList),
    blockSequenceVersioned: sentinelSdk("arm64-ios27.2, arm64e-ios27.2", blockList),
    blockSequenceQuoted: sentinelSdk("'arm64-ios'", blockList),
  };

  it("executed: each new shape loads every sentinel, read directly", () => {
    const got = readSdks(shapes);
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      for (const s of ["_objc_msgSend", "_strlen", "_swift_once", "_OBJC_CLASS_$_NSString", "_OBJC_METACLASS_$_NSString",
        "_objc_retain", "_memcpy", "_$sSSN", "_OBJC_CLASS_$_NSURL"]) {
        expect(r.tokens, `${name}: ${s}`).toContain(s);
      }
      expect(r.tokens, name).toHaveLength(10);
    }
  });

  it("executed: each new shape clears a fixture app end to end, census before CLEAR", () => {
    for (const [name, sdk] of Object.entries(shapes)) {
      inTemp((dir) => {
        const r = runCheck(dir, sdk, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS, ["_memcpy", "libSystem"]) } });
        expect(r.status, `${name}: ${r.text}`).toBe(0);
        const census = r.report.indexOf("SDK stub census, read before any verdict");
        expect(census, name).toBeGreaterThan(-1);
        expect(census, name).toBeLessThan(r.report.indexOf("RESULT: CLEAR."));
      });
    }
  });

  it("executed: the repair7 block sequence fixture, which exported nothing before, now loads", () => {
    const got = readSdks({
      repair7: one("exports:\n  - targets: [ arm64-ios ]\n    symbols:\n      - _system_thing\n" +
        "  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n"),
    }).repair7;
    expect(got.ok, got.message).toBe(true);
    expect(got.tokens).toEqual(["_other_thing", "_system_thing"]);
  });

  it("executed: only arm64-ios exactly or with a numeric version places; every other spelling loads nothing", () => {
    const accepted = ["arm64-ios", "arm64-ios27", "arm64-ios27.2", "arm64-ios27.2.1", "arm64-ios0", "'arm64-ios27.2'"];
    const refused = [
      "arm64e-ios", "arm64e-ios27.2", "armv7-ios", "armv7s-ios", "armv7-ios27.2", "x86_64-ios", "x86_64-ios27.2",
      "arm64-ios-simulator", "arm64-ios27.2-simulator", "x86_64-ios-simulator", "arm64-ios27-simulator",
      "arm64-maccatalyst", "x86_64-maccatalyst", "arm64-ios13.1-macabi", "arm64-ios27.2-macabi", "arm64-iosmac",
      "arm64-macos", "arm64-macos27.2", "arm64-ios27.2.1.4", "arm64-ios27.x", "arm64-ios.27", "arm64-ios27.",
      "arm64-ios-27.2", "ARM64-IOS", "arm64-iOS", "arm64-ios٢٧", "arm64", "ios", "arm64-apple-ios27.2",
      "'arm64-ios 27.2'",
    ];
    const cases: Record<string, Sdk> = {};
    for (const [i, t] of [...accepted, ...refused].entries()) {
      cases[`flow ${i} ${t}`] = one(v4(`exports:\n  - targets: [ ${t} ]\n    symbols: [ _probe_symbol ]\n`));
      cases[`block ${i} ${t}`] = one(v4(`exports:\n  - targets:\n      - ${t}\n    symbols:\n      - _probe_symbol\n`));
    }
    const got = readSdks(cases);
    for (const [name, r] of Object.entries(got)) {
      const t = name.split(" ").slice(2).join(" ");
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      if (accepted.includes(t)) expect(r.tokens, name).toEqual(["_probe_symbol"]);
      else expect(r.tokens, name).toEqual([]);
    }
    // And an archs list still places by arm64 exactly, never by a version or a target spelling.
    const archs = readSdks({
      arm64: one("exports:\n  - archs: [ arm64 ]\n    symbols: [ _probe_symbol ]\n"),
      arm64Block: one("exports:\n  - archs:\n      - arm64\n    symbols: [ _probe_symbol ]\n"),
      arm64Versioned: one("exports:\n  - archs: [ arm64-ios27.2 ]\n    symbols: [ _probe_symbol ]\n"),
      arm64Target: one("exports:\n  - archs: [ arm64-ios ]\n    symbols: [ _probe_symbol ]\n"),
      arm64e: one("exports:\n  - archs: [ arm64e ]\n    symbols: [ _probe_symbol ]\n"),
    });
    expect(archs.arm64.tokens).toEqual(["_probe_symbol"]);
    expect(archs.arm64Block.tokens).toEqual(["_probe_symbol"]);
    for (const n of ["arm64Versioned", "arm64Target", "arm64e"]) expect(archs[n].tokens, n).toEqual([]);
  });

  it("executed: a versioned and an exact entry in one block, and both keys stated, still need every key", () => {
    const got = readSdks({
      both: one(v4("exports:\n  - targets: [ arm64e-ios27.2, arm64-ios27.2 ]\n    symbols: [ _probe_symbol ]\n")),
      bothKeysOk: one(v4("exports:\n  - targets: [ arm64-ios27.2 ]\n    archs: [ arm64 ]\n    symbols: [ _probe_symbol ]\n")),
      bothKeysBad: one(v4("exports:\n  - targets:\n      - arm64-ios27.2\n    archs: [ x86_64 ]\n    symbols: [ _probe_symbol ]\n")),
    });
    expect(got.both.tokens).toEqual(["_probe_symbol"]);
    expect(got.bothKeysOk.tokens).toEqual(["_probe_symbol"]);
    expect(got.bothKeysBad.tokens).toEqual([]);
  });
});

describe("file level placement is never inherited, and the census names it", () => {
  it("executed: blocks with no placement of their own export nothing under any file level placement", () => {
    const unplaced = "exports:\n  - symbols: [ _probe_symbol ]\n  - symbols:\n      - _probe_block\n";
    const got = readSdks({
      deviceFile: one(v4(unplaced, "[ arm64-ios ]")),
      versionedFile: one(v4(unplaced, "[ arm64-ios27.2 ]")),
      simulatorFile: one(v4(unplaced, "[ arm64-ios-simulator ]")),
      arm64eFile: one(v4(unplaced, "[ arm64e-ios ]")),
      archsFile: one(`archs: [ arm64 ]\nplatform: ios\n${unplaced}`),
      // A simulator document with placed blocks of its own exports nothing either. Repair28:
      // the arm64e document below is the real iPhoneOS 27.2 presentation, tbd-version 4, file
      // level arm64e-ios, no arm64 anywhere, so its own arm64e block now loads; that one
      // answer is corrected by the real census, every other case here stands.
      simulatorPlaced: one(v4("exports:\n  - targets: [ arm64-ios-simulator ]\n    symbols: [ _probe_symbol ]\n",
        "[ arm64-ios-simulator ]")),
      arm64ePlaced: one(v4("exports:\n  - targets:\n      - arm64e-ios\n    symbols: [ _probe_symbol ]\n", "[ arm64e-ios ]")),
    });
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      if (name !== "arm64ePlaced") expect(r.tokens, name).toEqual([]);
    }
    expect(got.arm64ePlaced.tokens).toEqual(["_probe_symbol"]);
    const line = (r: Read) => r.census.find((l) => l.includes("in a document whose file level placement holds an accepted entry"));
    expect(line(got.deviceFile)).toContain(": 2 (file level placement is never inherited, as in tapi)");
    expect(line(got.versionedFile)).toContain(": 2 (");
    expect(line(got.archsFile)).toContain(": 2 (");
    expect(line(got.simulatorFile)).toContain(": 0 (");
    expect(line(got.arm64eFile)).toContain(": 0 (");
    expect(got.deviceFile.census.join("\n")).toContain("it states no targets or archs of its own x2");
  });

  it("executed: an SDK whose sentinels sit only under file level placement fails as a parser failure naming it", () => {
    inTemp((dir) => {
      const sdk = sentinelSdk("arm64-ios", flowList);
      for (const rel of Object.keys(sdk)) sdk[rel] = sdk[rel].replace(/  - targets: \[ arm64-ios \]\n    /, "  - ");
      sdk["usr/lib/libLoaded.tbd"] = v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _loaded_symbol ]\n");
      const r = runCheck(dir, sdk, { LabelLeaf: { defined: def("_main"), undefined: und(["_loaded_symbol", "libLoaded"]) } });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("SDK parser failure, not an app symbol verdict");
      expect(r.report).toContain("in a document whose file level placement holds an accepted entry: 4 (");
      expect(r.report).not.toContain("RESULT: CLEAR");
    });
  });
});

describe("nothing and refusal shapes, in every list form", () => {
  it("executed: commented, quoted, duplicated, undefineds, nested, and mixed lists export nothing", () => {
    const placed = (body: string) => one(v4(`exports:\n  - targets: [ arm64-ios ]\n${body}`));
    const got = readSdks({
      commentedItems: placed("    symbols:\n      # - _probe_symbol\n"),
      commentedKey: placed("    # symbols:\n    #   - _probe_symbol\n    weak-symbols: [ ]\n"),
      commentedTarget: one(v4("exports:\n  - targets:\n      # - arm64-ios\n      - arm64e-ios\n    symbols: [ _probe_symbol ]\n")),
      quotedSequence: placed('    symbols: "- _probe_symbol"\n'),
      quotedFlow: placed("    symbols: '[ _probe_symbol ]'\n"),
      duplicatedMixed: placed("    symbols: [ _other ]\n    symbols:\n      - _probe_symbol\n"),
      duplicatedBlocks: placed("    symbols:\n      - _probe_symbol\n    symbols:\n      - _other\n"),
      duplicatedTargets: one(v4("exports:\n  - targets:\n      - arm64-ios\n    targets: [ arm64-ios ]\n    symbols: [ _probe_symbol ]\n")),
      undefineds: one(v4("undefineds:\n  - targets:\n      - arm64-ios\n    symbols:\n      - _probe_symbol\n")),
      nestedItem: placed("    symbols:\n      - [ _probe_symbol ]\n"),
      mappingItem: placed("    symbols:\n      - name: _probe_symbol\n"),
      mappingKeyItem: placed("    symbols:\n      - _probe_symbol:\n"),
      emptyItem: placed("    symbols:\n      -\n        - _probe_symbol\n"),
      runOnItem: placed("    symbols:\n      - _probe\n        _symbol\n"),
      spacedItem: placed("    symbols:\n      - _probe_symbol extra\n"),
      commaItem: placed("    symbols:\n      - _probe_symbol,_other\n"),
      afterQuote: placed("    symbols:\n      - '_probe_symbol' extra\n"),
      mixedOneBad: placed("    symbols:\n      - _probe_symbol\n      - [ _other ]\n"),
      nestedTargets: one(v4("exports:\n  - targets:\n      - arm64-ios\n      - [ arm64e-ios ]\n    symbols: [ _probe_symbol ]\n")),
      unplacedBlock: one(v4("exports:\n  - symbols:\n      - _probe_symbol\n")),
      otherKeyBlock: placed("    metadata:\n      - _probe_symbol\n"),
    });
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, `${name}: ${r.message}`).toBe(true);
      expect(r.tokens, name).toEqual([]);
    }
  });

  it("executed: block sequence lines this grammar cannot place refuse the whole stub by name", () => {
    const placed = (body: string) => one(v4(`exports:\n  - targets: [ arm64-ios ]\n${body}`));
    const got = readSdks({
      anchor: placed("    symbols:\n      - &a _probe_symbol\n"),
      alias: placed("    symbols:\n      - *a\n"),
      tag: placed("    symbols:\n      - !str _probe_symbol\n"),
      unclosed: placed("    symbols:\n      - '_probe_symbol\n    weak-symbols: [ _w ]\n"),
      unclosedDouble: placed('    symbols:\n      - "_probe_symbol\n'),
      misaligned: placed("    symbols:\n      - _probe_symbol\n     - _other\n"),
      strayAtItems: placed("    symbols:\n      - _probe_symbol\n      junk\n"),
      // Repair20 reads a sequence at the key column; its cases stand in the repair20 tests.
      tabbed: placed("    symbols:\n      \t- _probe_symbol\n"),
    });
    for (const [name, r] of Object.entries(got)) {
      expect(r.ok, name).toBe(false);
      expect(r.message, name).toContain("FAIL CLOSED: the SDK stub <sdk>/usr/lib/libProbe.tbd carries an export or reexport block line this parser cannot place");
      expect(r.census[0], name).toContain("SDK stub census, partial: the stub read stopped at usr/lib/libProbe.tbd");
    }
  });

  it("executed: JSON and tbd-version 5 or later still refuse by name, with the census read so far first", () => {
    for (const [name, body] of Object.entries({
      json: '{ "tbd-version": 5, "main_library": {} }\n',
      v5: "--- !tapi-tbd\ntbd-version: 5\ntargets: [ arm64-ios ]\nexports:\n  - targets:\n      - arm64-ios\n    symbols:\n      - _strlen\n...\n",
      v6Second: v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _a ]\n") + "--- !tapi-tbd\ntbd-version: 6\n...\n",
    })) {
      inTemp((dir) => {
        const sdk = { ...sentinelSdk("arm64-ios", flowList), "usr/lib/zz/libLast.tbd": body };
        const r = runCheck(dir, sdk, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) } });
        expect(r.status, `${name}: ${r.text}`).toBe(1);
        expect(r.report, name).toContain("a shape this parser does not read");
        const census = r.report.indexOf("SDK stub census, partial: the stub read stopped at usr/lib/zz/libLast.tbd");
        expect(census, `${name}: ${r.report}`).toBeGreaterThan(-1);
        expect(census, name).toBeLessThan(r.report.indexOf("a shape this parser does not read"));
        expect(r.report, name).toContain("RESULT: FAIL CLOSED.");
        expect(r.report, name).not.toContain("RESULT: CLEAR");
      });
    }
  });
});

describe("the sentinel self test fails closed with its own plain error", () => {
  // Each with the loaded count left: ten in the full sentinel SDK, one fewer for a dropped
  // symbol, two fewer for the dropped NSString class and its metaclass.
  const missing: Array<[string, number, (sdk: Sdk) => void]> = [
    ["_objc_msgSend", 9, (s) => { s["usr/lib/libobjc.A.tbd"] = s["usr/lib/libobjc.A.tbd"].replace("_objc_msgSend, ", ""); }],
    ["_strlen", 9, (s) => { s["usr/lib/libSystem.B.tbd"] = s["usr/lib/libSystem.B.tbd"].replace("_strlen, ", ""); }],
    ["_swift_once", 9, (s) => { s["usr/lib/swift/libswiftCore.tbd"] = s["usr/lib/swift/libswiftCore.tbd"].replace("_swift_once, ", ""); }],
    ["_OBJC_CLASS_$_NSString", 8, (s) => {
      const p = "System/Library/Frameworks/Foundation.framework/Foundation.tbd";
      s[p] = s[p].replace("NSString, ", "");
    }],
  ];

  it("executed: an SDK missing any one sentinel fails as an SDK parser failure with the census, never UNRESOLVED", () => {
    for (const [sentinel, left, drop] of missing) {
      inTemp((dir) => {
        const sdk = sentinelSdk("arm64-ios", flowList);
        drop(sdk);
        // Hundreds of system references the SDK lacks: the parser failure stops before any is
        // resolved, so none can be reported as an app defect.
        const refs: Array<[string, string]> = Array.from({ length: 400 }, (_, i) => [`_sys_${i}`, "libSystem"]);
        const r = runCheck(dir, sdk, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS, ...refs) } });
        expect(r.status, `${sentinel}: ${r.text}`).toBe(1);
        expect(r.report).toContain(`RESULT: FAIL CLOSED. SDK parser failure, not an app symbol verdict: ${left} exported symbols were loaded from 4 stubs and the sentinel symbols ${sentinel} are not among them.`);
        expect(r.report).toContain("The stub census above names what it read. No app symbol was resolved");
        expect(r.report).toContain(`${sentinel} no`);
        expect(r.report.indexOf("SDK stub census, read before any verdict")).toBeLessThan(r.report.indexOf("SDK parser failure"));
        for (const absent of ["UNRESOLVED", "RESULT: CLEAR", "Strong undefined symbols examined", "_sys_0"]) {
          expect(r.report, `${sentinel}: ${absent}`).not.toContain(absent);
        }
      });
    }
  });

  it("executed: the run 49543634318 shape stops at the parser failure, not UNRESOLVED (5485)", () => {
    inTemp((dir) => {
      // A loaded set of thousands with no sentinel in it, the way the real run loaded 9,921, and
      // 5,485 system references across ten binaries' worth of names.
      const loaded = Array.from({ length: 9_921 }, (_, i) => `_loaded_${i}`);
      const rows: string[] = [];
      for (let i = 0; i < loaded.length; i += 4) rows.push(loaded.slice(i, i + 4).join(", ") + (i + 4 < loaded.length ? "," : ""));
      const sdk: Sdk = {
        "usr/lib/libLoaded.tbd": v4(`exports:\n  - targets: [ arm64-ios ]\n    symbols: [ ${rows.join("\n                 ")} ]\n`),
        "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
          v4("exports:\n  - targets: [ arm64-ios-unknown-shape ]\n    objc-classes: [ NSString ]\n"),
      };
      const refs: Array<[string, string]> = Array.from({ length: 5_485 }, (_, i) => [`_system_${i}`, i % 2 ? "libSystem" : "libswiftCore"]);
      const r = runCheck(dir, sdk, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS, ...refs) } });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("SDK exported symbols loaded: 9921");
      expect(r.report).toContain("SDK parser failure, not an app symbol verdict: 9921 exported symbols were loaded from 2 stubs");
      expect(r.report).toContain("_objc_msgSend, _strlen, _swift_once, _OBJC_CLASS_$_NSString are not among them");
      expect(r.report).toContain("block placement entries, every distinct targets and archs entry in every section, undefineds and reexported libraries, mixed and nested lists included: arm64-ios x1, arm64-ios-unknown-shape x1");
      expect(r.report).not.toContain("UNRESOLVED");
      expect(r.report.split("\n").length).toBeLessThan(60);
    });
  });

  it("executed: an SDK lacking the sentinels never passes, even when every app reference resolves", () => {
    inTemp((dir) => {
      const sdk: Sdk = { "usr/lib/libLoaded.tbd": v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _loaded_symbol ]\n") };
      const r = runCheck(dir, sdk, { LabelLeaf: { defined: def("_main", "_objc_msgSend", "_strlen", "_swift_once"),
        undefined: und(["_loaded_symbol", "libLoaded"]) } });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("SDK parser failure");
      expect(r.report).not.toContain("RESULT: CLEAR");
    });
  });

  it("executed: the sentinels are a self test, never an allowlist for app references", () => {
    inTemp((dir) => {
      // A sentinel named against a shipped binary that does not define it still fails, by the
      // two level namespace rule: the SDK holding it is not the named binary.
      const r = runCheck(dir, sentinelSdk("arm64-ios", flowList), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS, ["_strlen", "Foo"]) },
        Foo: { defined: def("_fooFunc"), undefined: und(["_objc_msgSend", "libobjc"]) },
      });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("UNRESOLVED (1)");
      expect(r.report).toContain("LabelLeaf: _strlen (expected in Foo (named shipped binary does not define it))");
    });
  });
});

describe("a working SDK still fails real missing symbols", () => {
  it("executed: one missing shipped symbol and one missing system symbol fail UNRESOLVED naming both", () => {
    for (const [name, sdk] of Object.entries({
      classic: CLASSIC,
      versioned: sentinelSdk("arm64-ios27.2", flowList),
      blockSequence: sentinelSdk("arm64-ios", blockList),
    })) {
      inTemp((dir) => {
        const r = runCheck(dir, sdk, {
          LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS, ["_fooMissing", "Foo"], ["_systemMissing", "libSystem"]) },
          Foo: { defined: def("_fooFunc"), undefined: und(["_strlen", "libSystem"]) },
        });
        expect(r.status, `${name}: ${r.text}`).toBe(1);
        expect(r.report, name).toContain("UNRESOLVED (2): the loader would refuse to launch this build.");
        expect(r.report, name).toContain("  LabelLeaf: _fooMissing (expected in Foo (named shipped binary does not define it))");
        expect(r.report, name).toContain("  LabelLeaf: _systemMissing (expected in libSystem)");
        expect(r.report, name).toContain("_objc_msgSend yes, _strlen yes, _swift_once yes, _OBJC_CLASS_$_NSString yes");
        expect(r.report, name).not.toContain("RESULT: CLEAR");
        expect(r.report, name).not.toContain("SDK parser failure");
      });
    }
  });
});

// The census fixture, counted by hand at the desk line by line: five stubs and six documents,
// one without a header and one with an untagged header; nine blocks, five placed (one by a
// versioned entry, one by archs arm64, one by a block sequence targets list, the reexport, and
// libswiftCore's), four unplaced for four different reasons; one block sequence symbols list;
// a block scalar, a nested list, a wrapped list, an other key, and a stub with no exports.
const CENSUS: Sdk = {
  "System/Library/Frameworks/Foundation.framework/Foundation.tbd":
    "--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios, arm64e-ios ]\ninstall-name: '/System/Library/Frameworks/Foundation.framework/Foundation'\nexports:\n  - targets: [ arm64-ios27.2 ]\n    symbols: [ _f1, _f2 ]\n    objc-classes: [ NSString ]\n  - symbols: [ _f3 ]\n  - targets: [ arm64e-ios ]\n    symbols: [ _f4 ]\n...\n",
  "usr/lib/libobjc.A.tbd":
    "archs: [ arm64 ]\nplatform: ios\nexports:\n  - archs: [ x86_64 ]\n    symbols: [ _o1 ]\n  - archs: [ arm64 ]\n    symbols:\n      - _objc_msgSend\n      - '_o2'\n",
  "usr/lib/libSystem.B.tbd":
    "---\ntbd-version: 4\ntargets: [ arm64-ios ]\nexports:\n  - targets:\n      - arm64-ios\n    symbols: [ _strlen,\n                 _s2 ]\n...\n--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ _dup1 ]\n    symbols: [ _dup2 ]\nreexports:\n  - targets: [ arm64-ios ]\n    metadata: kept as text\n    symbols: [ _r1 ]\n...\n",
  "usr/lib/swift/libswiftCore.tbd":
    "--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ _swift_once ]\n    weak-symbols: |\n      _w1\n    objc-ivars: [ [ X ] ]\n...\n",
  "usr/lib/libEmpty.tbd":
    "--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\ninstall-name: '/usr/lib/libEmpty.dylib'\n...\n",
};
const CENSUS_LINES: string[] = [
  "SDK stub census, read before any verdict (counts, key names, placement entries, and stub paths only, no stub body):",
  "  stubs read whole: 5; documents read: 6",
  "  tbd-version per document: 4 x5, none stated x1",
  "  document tags: !tapi-tbd x4, no document header x1, no tag x1",
  "  top level keys, per document: exports x5, targets x5, tbd-version x5, install-name x2, archs x1, platform x1, reexports x1",
  "  file level placement entries, every distinct targets and archs entry: arm64-ios x5, arm64 x1, arm64e-ios x1",
  "  block placement entries, every distinct targets and archs entry in every section, undefineds and reexported libraries, mixed and nested lists included: arm64-ios x4, arm64 x1, arm64-ios27.2 x1, arm64e-ios x1, x86_64 x1",
  "  a block is placed only by its own targets entry arm64-ios exactly or arm64-ios with a numeric version only, or its own archs entry arm64 exactly; repair28 as repair32 accounts it whole in one judgment, in a tbd-version 4 document whose file level targets hold arm64e-ios exactly and that states no accepted arm64 entry anywhere gate visible, no ambiguous block or mapping, no unread targets or archs key, and no line or node unaccounted or blocking, a plain scalar holding a mapping indicator included, a block whose only placement key is targets holding arm64e-ios exactly is placed too, arm64e.x1-ios never places alone; fallback blocks placed: 0",
  "  blocks: exports 8 read, 4 placed, 4 unplaced; reexports 1 read, 1 placed, 0 unplaced",
  "  unplaced blocks by the reason they contributed nothing: a known key stated twice made it ambiguous x1, it states no targets or archs of its own x1, its archs hold no arm64 x1, its targets hold no accepted entry x1",
  "  unplaced blocks stating no placement of their own in a document whose file level placement holds an accepted entry: 1 (file level placement is never inherited, as in tapi)",
  "  known keys in blocks: symbols x10, targets x6, archs x2, objc-classes x1, objc-ivars x1, weak-symbols x1",
  "  other keys in blocks: metadata x1",
  "  list forms of known keys: flow list x16, block sequence x2, block scalar, contributed nothing x1, flow list, nested, contributed nothing x1, flow list, wrapped x1",
  "  exported symbols loaded: 10",
  "  stubs yielding no symbols: 1 of 5",
  "  lowest per stub yields: 0 usr/lib/libEmpty.tbd; 1 usr/lib/swift/libswiftCore.tbd; 2 usr/lib/libobjc.A.tbd; 3 usr/lib/libSystem.B.tbd; 4 System/Library/Frameworks/Foundation.framework/Foundation.tbd",
  "  highest per stub yields: 4 System/Library/Frameworks/Foundation.framework/Foundation.tbd; 3 usr/lib/libSystem.B.tbd; 2 usr/lib/libobjc.A.tbd; 1 usr/lib/swift/libswiftCore.tbd; 0 usr/lib/libEmpty.tbd",
  "  sentinel stubs: Foundation System/Library/Frameworks/Foundation.framework/Foundation.tbd: yield 4, blocks read 3, placed 1; libobjc usr/lib/libobjc.A.tbd: yield 2, blocks read 2, placed 1; libSystem usr/lib/libSystem.B.tbd: yield 3, blocks read 3, placed 2; libswiftCore usr/lib/swift/libswiftCore.tbd: yield 1, blocks read 1, placed 1; not found: UIKit",
  "  sentinel symbols in the loaded set: _objc_msgSend yes, _strlen yes, _swift_once yes, _OBJC_CLASS_$_NSString yes",
];

describe("the stub census", () => {
  it("executed: census counts match the hand counted fixture exactly, in the report, before CLEAR", () => {
    inTemp((dir) => {
      const r = runCheck(dir, CENSUS, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS, ["_f1", "Foundation"]) } });
      expect(r.status, r.text).toBe(0);
      const lines = r.report.split("\n");
      const start = lines.indexOf(CENSUS_LINES[0]);
      expect(start, r.report).toBeGreaterThan(-1);
      expect(lines.slice(start, start + CENSUS_LINES.length)).toEqual(CENSUS_LINES);
      expect(lines[start - 1]).toBe("SDK exported symbols loaded: 10");
      expect(start).toBeLessThan(lines.findIndex((l) => l.startsWith("RESULT: CLEAR.")));
    });
  });

  it("executed: the census is bounded apart from the whole placement listing, and carries no stub body", () => {
    const targets = Array.from({ length: 120 }, (_, i) => `arm64-ios${i}x`);
    const got = readSdks({
      wide: {
        ...sentinelSdk("arm64-ios", flowList),
        "usr/lib/libWide.tbd": v4(`exports:\n  - targets: [ ${targets.join(", ")} ]\n    symbols: [ _body_only_secret_one ]\n` +
          "  - targets: [ arm64-ios ]\n    symbols: [ _body_only_secret_two, '_quoted body text' ]\n" +
          "    metadata: 'free text that must not print'\n"),
      },
    }).wide;
    expect(got.ok, got.message).toBe(true);
    const text = got.census.join("\n");
    expect(got.census.length).toBe(CENSUS_LINES.length);
    // Repair20: no cap drops a distinct placement entry, all 120 stated here included.
    for (const t of targets) expect(text, t).toContain(`${t} x1`);
    for (const line of got.census.filter((l) => l.includes("placement entries,"))) {
      expect(line).not.toContain("more distinct");
    }
    for (const body of ["_body_only_secret", "quoted body text", "free text", "_objc_retain", "NSURL", "/usr/lib/libobjc.A.dylib"]) {
      expect(text, body).not.toContain(body);
    }
    for (const line of got.census.filter((l) => !l.includes("placement entries,"))) {
      expect(line.length, line).toBeLessThan(2_000);
    }
  });

  it("executed: stub derived names that are not plain text print quoted and cut, never as report lines", () => {
    const got = readSdks({
      odd: {
        ...sentinelSdk("arm64-ios", flowList),
        "usr/lib/libOdd.tbd": v4("exports:\n  - targets: [ 'RESULT: CLEAR. forged', 'x\\ny' ]\n    symbols: [ _a ]\n"),
      },
    }).odd;
    const text = got.census.join("\n");
    expect(text).toContain("'RESULT: CLEAR. forged' x1");
    for (const line of got.census) expect(line.startsWith("RESULT:"), line).toBe(false);
    expect(text).not.toMatch(/FAIL|UNRESOLVED/);
  });

  it("executed: a deadline crossing in the stub phase leaves the partial census and no CLEAR", () => {
    inTemp((dir) => {
      const sdk = { ...sentinelSdk("arm64-ios", flowList), "usr/lib/zz/libSlow.tbd": v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _a ]\n") };
      // Build the fixture with the CLI once, then run main() in process with a slow stub read.
      const first = runCheck(dir, sdk, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) } });
      expect(first.status, first.text).toBe(0);
      const report = join(dir, "slow-report.txt");
      const r = spawnSync("python3", ["-c", [
        "import importlib.util, sys, time",
        `spec = importlib.util.spec_from_file_location("symbols", ${JSON.stringify(SCRIPT)})`,
        "mod = importlib.util.module_from_spec(spec)", "spec.loader.exec_module(mod)",
        "original = mod._strip_stub_comments",
        "calls = []",
        "def slow(text):",
        "    calls.append(1)",
        "    if len(calls) == 3:",
        "        time.sleep(max(0.0, mod._STATE['deadline'] - time.monotonic()) + 0.5)",
        "    return original(text)",
        "mod._strip_stub_comments = slow",
        `sys.argv = ['check', ${JSON.stringify(join(dir, "LabelLeaf.ipa"))}, '--sdk', ${JSON.stringify(join(dir, "sdk"))}, ` +
          `'--report', ${JSON.stringify(report)}, '--deadline-seconds', '12']`,
        "print('exit', mod.main())",
      ].join("\n")], { encoding: "utf8", timeout: 120_000,
        env: { ...process.env, NM_DIR: join(dir, "nm"), PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}` } });
      expect(r.stdout, r.stderr).toContain("exit 1");
      const text = readFileSync(report, "utf8");
      // The third stub's parse crosses the deadline; it was read whole, and the deadline read
      // after it refuses, so the census is partial with three stubs counted and no verdict.
      expect(text).toContain("SDK stub census, partial: the stub read stopped after the last stub read whole");
      expect(text).toContain("stubs read whole: 3");
      expect(text).toContain("ran past its overall time bound at after reading SDK stub 3");
      expect(text).toContain("ran past its overall time bound");
      expect(text).not.toContain("RESULT: CLEAR");
    });
  });
});

describe("the workflow guards still hold with the census in the report", () => {
  const make = (dir: string, report: string) => {
    mkdirSync(join(dir, "report"), { recursive: true });
    mkdirSync(join(dir, "bin"), { recursive: true });
    writeFileSync(join(dir, "LabelLeaf.ipa"), "fake ipa bytes\n");
    writeFileSync(join(dir, "report", "symbol-check.txt"), report);
    writeFileSync(join(dir, "report", "SHA256SUMS.txt"),
      `${sha("fake ipa bytes\n")}  LabelLeaf.ipa\n${sha(report)}  report/symbol-check.txt\n`);
    writeFileSync(join(dir, "bin", "xcrun"), "#!/usr/bin/env bash\necho stub altool ran\n", { mode: 0o755 });
    return { RUNNER_TEMP: dir, IPA_PATH: join(dir, "LabelLeaf.ipa"), HOME: dir,
      PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
      ASC_API_KEY_P8_BASE64: Buffer.from("synthetic").toString("base64"),
      ASC_KEY_ID: "SYNTHETIC", ASC_ISSUER_ID: "synthetic" };
  };

  it("executed: a real census bearing CLEAR report passes the upload report read; a parser failure report refuses before any key", () => {
    const clear = inTemp((dir) => runCheck(dir, CENSUS, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) } }).report);
    expect(clear).toContain("SDK stub census, read before any verdict");
    expect(clear).toContain("RESULT: CLEAR.");
    inTemp((dir) => {
      const r = runStep("Upload to App Store Connect", dir, make(dir, clear));
      expect(r.status, r.text).toBe(0);
      expect(r.text).toContain("stub altool ran");
    });
    const parser = inTemp((dir) => {
      const sdk = sentinelSdk("arm64-ios", flowList);
      sdk["usr/lib/swift/libswiftCore.tbd"] = sdk["usr/lib/swift/libswiftCore.tbd"].replace("_swift_once, ", "");
      return runCheck(dir, sdk, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) } }).report;
    });
    expect(parser).toContain("SDK parser failure");
    inTemp((dir) => {
      const r = runStep("Upload to App Store Connect", dir, make(dir, parser));
      expect(r.status).toBe(1);
      expect(r.text).toContain("did not clear");
      expect(r.text).not.toContain("stub altool ran");
      expect(existsSync(join(dir, ".appstoreconnect"))).toBe(false);
    });
  });

  it("the gate step runs the checker exactly as repair18 did, and the census needs no workflow line", () => {
    expect(step("Symbol check on the finished IPA (gate)")).toContain(
      'python3 -u scripts/check_ipa_symbols.py "$IPA_PATH" --report "$RUNNER_TEMP/report/symbol-check.txt"');
    expect(step("Symbol check on the finished IPA (gate)")).toContain("timeout-minutes: 25");
    expect(step("Upload build logs on failure")).toContain("${{ runner.temp }}/report/");
  });
});
