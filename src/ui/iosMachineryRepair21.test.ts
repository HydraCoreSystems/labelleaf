import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR21. Both blind repair20 audits found no false CLEAR path and
// blocked on census completeness: a placement list in a flow mapping nested in a flow list
// was omitted in exports, undefineds, reexported libraries, and unknown keys; a nested dash
// mapping, a tab between a dash and its key, and a wrapped list whose continuation began with
// a key shaped entry were absent; the mapping text regex invented an entry inside a quoted
// scalar; and nesting some fifteen hundred deep raised a recursion error with no census.
// This repair reads flow values once, quote aware and iterative, under one stated nesting
// limit whose breach fails closed with the partial census. Machinery only, synthetic
// fixtures only: no runner, real SDK, real IPA, archive, or upload is proved here.

const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair21-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair21-sdk-')",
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

describe("a placement list in a flow mapping nested in a flow list", () => {
  it("executed: every audit shape, and fresh nesting in any order, prints its entries", () => {
    const got = readSdks({
      auditAExports: one(v4("exports: [ { targets: [ zzz-expflow ], symbols: [ _A ] } ]\n")),
      auditAUndefineds: one(v4("undefineds: [ { targets: [ zzz-undflow ] } ]\n" + placedA)),
      auditAWrapped: one(v4("reexported-libraries: [ { targets: [ zzz-r1,\n zzz-r2 ], libraries: [ /x ] } ]\n" + placedA)),
      auditAUnknown: one(v4("exports:\n  - targets: [ arm64-ios ]\n    meta: [ { archs: [ zzz-other ] } ]\n    symbols: [ _A ]\n")),
      auditBListMap: one(v4("undefineds:\n  - meta: [ { targets: [ zzz-listmap ] } ]\n" + placedA)),
      fresh: one(v4(
        "undefineds:\n" +
        "  - meta: {a: {b: [{c: {targets: [zzz-deepmap, zzz-deepmap]}}]}}\n" +
        "  - tight: [[targets:[zzz-implicit]],{\"archs\" : [zzz-tight]}]\n" +
        "  - anchored: &m [ { targets: &t [ zzz-anchor ] } ]\n" +
        "  - complex: { ? targets: [ zzz-complex ] }\n" +
        "  - next:\n      [ { targets: [ zzz-nextmeta ] } ]\n" +
        "  - targets:\n      [ zzz-nextline ]\n" +
        "  - - [ { targets: [ zzz-dashflow ] } ]\n" + placedA)),
      duplicates: one(v4("undefineds: [ {targets: [zzz-d, zzz-d]}, {targets: [zzz-d]} ]\n" + placedA)),
      mixed: one(v4("exports:\n  - targets: [ arm64-ios, [ zzz-nested ], {k: zzz-map}, {targets: [ zzz-inner ]}, zzz spaced ]\n    symbols: [ _P ]\n")),
      inSymbols: one(v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ { targets: [ zzz-insymbols ] } ]\n")),
    });
    expect(got.auditAExports.tokens).toEqual([]);
    expect(blockLine(got.auditAExports)).toContain("zzz-expflow x1");
    for (const [name, want] of Object.entries({
      auditAUndefineds: ["zzz-undflow x1"], auditAWrapped: ["zzz-r1 x1", "zzz-r2 x1"],
      auditAUnknown: ["zzz-other x1"], auditBListMap: ["zzz-listmap x1"],
      fresh: ["zzz-deepmap x2", "zzz-implicit x1", "zzz-tight x1", "zzz-anchor x1",
        "zzz-complex x1", "zzz-nextmeta x1", "zzz-nextline x1", "zzz-dashflow x1"],
      duplicates: ["zzz-d x3"], inSymbols: ["zzz-insymbols x1"],
    })) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      for (const t of want) expect(blockLine(got[name]), `${name} ${t}`).toContain(t);
    }
    // Census reading exports and places nothing: only the properly placed symbol loaded.
    for (const name of ["auditAUndefineds", "auditAWrapped", "auditAUnknown", "auditBListMap", "fresh", "duplicates"]) {
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
    expect(got.mixed.tokens).toEqual([]);
    expect(got.inSymbols.tokens).toEqual([]);
    for (const t of ["zzz-nested x1", "zzz-map", "zzz-inner x1", "zzz spaced"]) {
      expect(blockLine(got.mixed), t).toContain(t);
    }
  });

  it("executed: the flow exports stub names its placement before the sentinel failure, end to end", () => {
    inTemp((dir) => {
      const r = runCheck(dir, one(v4("exports: [ { targets: [ zzz-expflow ], symbols: [ _A ] } ]\n")), {
        LabelLeaf: { defined: def("_main", "_objc_msgSend", "_strlen", "_swift_once"),
          undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("zzz-expflow x1");
      expect(r.report.indexOf("zzz-expflow")).toBeLessThan(r.report.indexOf("SDK parser failure"));
      expect(r.report).not.toContain("UNRESOLVED");
      expect(r.report).not.toContain("RESULT: CLEAR");
    });
  });
});

describe("repeated dashes, tabs, and wrapped continuations", () => {
  it("executed: the Audit B shapes and fresh variants read whole", () => {
    const got = readSdks({
      dashDash: one(v4("undefineds:\n  - - targets: [ zzz-dashdash ]\n" + placedA)),
      tabDash: one(v4("undefineds:\n  -\ttargets: [ zzz-tabdash ]\n" + placedA)),
      wrapped: one(v4("undefineds:\n  - targets: [ aaa,\nzzz: bbb, ccc-keep ]\n" + placedA)),
      fresh: one(v4(
        "undefineds:\n\ttargets: [ zzz-tabindent ]\n  - - -\tarchs : [ zzz-threedash ]\n" +
        "  - 'targets' : [ zzz-quotedkey ]\n" +
        "  - meta: [ { targets: [ ddd,\nyyy: eee, ccc-map ] } ]\n" +
        "  - targets:\n    - [ fff,\nwww: ggg, ccc-seq ]\n" +
        "  - targets:\n    - note: x\n      archs: [ zzz-seqmap ]\n" + placedA)),
      unclosed: one(v4("undefineds:\n  - targets: [ zzz-unclosed,\n" + placedA)),
    });
    expect(blockLine(got.dashDash)).toContain("zzz-dashdash x1");
    expect(blockLine(got.tabDash)).toContain("zzz-tabdash x1");
    for (const t of ["aaa x1", "'zzz: bbb' x1", "ccc-keep x1", "arm64-ios x1"]) {
      expect(blockLine(got.wrapped), t).toContain(t);
    }
    for (const t of ["zzz-tabindent x1", "zzz-threedash x1", "zzz-quotedkey x1", "'yyy: eee' x1",
      "ccc-map x1", "'www: ggg' x1", "ccc-seq x1", "zzz-seqmap x1"]) {
      expect(blockLine(got.fresh), t).toContain(t);
    }
    // A list that never closes gives the next section back instead of eating it.
    expect(blockLine(got.unclosed)).toContain("zzz-unclosed x1");
    expect(blockLine(got.unclosed)).toContain("arm64-ios x1");
    for (const [name, r] of Object.entries(got)) expect(r.tokens, name).toEqual(["_A"]);
  });
});

describe("quoted scalars count nothing, quoted entries read exact", () => {
  it("executed: escapes, doubled quotes, commas, brackets, and braces", () => {
    const got = readSdks({
      auditAFake: one(v4("exports:\n  - targets: [ arm64-ios ]\n    other: { note: 'targets: [ fake-scalar ]' }\n    symbols: [ _A ]\n")),
      quoted: one(v4(
        "exports:\n  - targets: [ arm64-ios ]\n" +
        "    meta: [ {note: \"a \\\" targets: [ fake-dq ]\", 'targets': [ 'q,comma', \"q]bracket\", '{q-brace}', zzz-real ]}, {note: 'it''s targets: [ fake-sq ]'} ]\n" +
        "    symbols: [ _A ]\n")),
      fakes: one(v4(
        "undefineds:\n  - meta: [ note targets, 'targets', \"targets: [ fake1 ]\" ]\n" +
        "  - note: 'targets: [ fake2 ]\n      still quoted'\n" +
        "  - targets: 'targets: [ fake3 ]'\n  - archs: plain\n" +
        "  - note2: plain\n      targets: [ fake4 ]\n  - note3: |\n      targets: [ fake5 ]\n" +
        "  # targets: [ fake6 ]\n" + placedA)),
      escapes: one(v4("undefineds:\n  - targets: [ \"a\\\"b\", 'c''d', zzz-esc ]\n" + placedA)),
    });
    expect(blockLine(got.auditAFake)).not.toContain("fake-scalar");
    for (const t of ["'q,comma' x1", "'q]bracket' x1", "'{q-brace}' x1", "zzz-real x1"]) {
      expect(blockLine(got.quoted), t).toContain(t);
    }
    expect(got.quoted.census.join("\n")).not.toContain("fake-");
    expect(got.fakes.census.join("\n")).not.toMatch(/fake[1-6]/);
    expect(blockLine(got.escapes)).toContain("zzz-esc x1");
    expect(blockLine(got.escapes)).toContain("c'd");
    for (const [name, r] of Object.entries(got)) expect(r.tokens, name).toEqual(["_A"]);
  });
});

describe("nesting is iterative and bounded, and past the limit fails closed with census", () => {
  const deepFlow = (n: number, inner: string) => "[".repeat(n) + ` ${inner} ` + "]".repeat(n);
  it("executed: two thousand flow levels and fifteen hundred dashes read, no recursion error", () => {
    const got = readSdks({
      flow: one(v4(`undefineds:\n  - targets: ${deepFlow(2000, "zzz-deep")}\n` + placedA)),
      dash: one(v4("undefineds:\n  - targets:\n    " + "- ".repeat(1500) + "zzz-dashdeep\n" + placedA)),
      maps: one(v4("undefineds:\n  - meta: " + "{a: ".repeat(900) + "{targets: [ zzz-mapdeep ]}" + "}".repeat(900) + "\n" + placedA)),
      atLimit: one(v4(`undefineds:\n  - targets: ${deepFlow(4096, "zzz-limit")}\n` + placedA)),
    });
    expect(blockLine(got.flow), got.flow.message).toContain("zzz-deep x1");
    expect(blockLine(got.dash), got.dash.message).toContain("zzz-dashdeep x1");
    expect(blockLine(got.maps), got.maps.message).toContain("zzz-mapdeep x1");
    expect(blockLine(got.atLimit), got.atLimit.message).toContain("zzz-limit x1");
    for (const [name, r] of Object.entries(got)) expect(r.tokens, name).toEqual(["_A"]);
  });

  it("executed: past the limit, flow, dash, and non placement alike refuse by name with the partial census", () => {
    const whole: Sdk = { "usr/lib/a.tbd": v4(placedA) };
    const stops: Record<string, string> = {
      flow: v4(`undefineds:\n  - targets: ${deepFlow(4097, "zzz-over")}\n`),
      dash: v4("undefineds:\n  - targets:\n    " + "- ".repeat(4097) + "zzz-over\n"),
      meta: v4(`undefineds:\n  - meta: ${deepFlow(5000, "x")}\n`),
      keyDash: v4("undefineds:\n  " + "- ".repeat(4097) + "targets: [ zzz-over ]\n"),
    };
    const cases: Record<string, Sdk> = { whole };
    for (const [name, body] of Object.entries(stops)) cases[name] = { ...whole, "usr/lib/b.tbd": body };
    const got = readSdks(cases);
    const owed = got.whole.census.slice(1, -1)
      .map((l) => l.replace("exported symbols loaded:", "exported symbols loaded before the stop:"));
    for (const name of Object.keys(stops)) {
      expect(got[name].ok, name).toBe(false);
      expect(got[name].message, name).toContain("FAIL CLOSED");
      expect(got[name].message, name).toContain("more than 4096 levels deep");
      expect(got[name].message, name).not.toContain("RecursionError");
      expect(got[name].census[0], name).toContain(
        "SDK stub census, partial: the stub read stopped at usr/lib/b.tbd, see below; the counts cover the 1 stubs read whole before it.");
      expect(got[name].census.slice(1), name).toEqual(owed);
      expect(got[name].census.join("\n"), name).not.toContain("zzz-over");
    }
  });

  it("executed: past the limit end to end, census before the refusal and no CLEAR", () => {
    inTemp((dir) => {
      const r = runCheck(dir, sentinelSdk(v4(`undefineds:\n  - targets: ${deepFlow(5000, "zzz-over")}\n`)), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("SDK stub census, partial:");
      expect(r.report.indexOf("SDK stub census, partial:")).toBeLessThan(r.report.indexOf("more than 4096 levels deep"));
      expect(r.report).toContain("RESULT: FAIL CLOSED.");
      expect(r.report).not.toContain("RESULT: CLEAR");
      expect(r.report).not.toContain("RecursionError");
    });
  });
});

describe("the preserved gate, no false CLEAR", () => {
  it("executed: a census shape beside the sentinels clears, real missing symbols still fail", () => {
    const probe = v4("undefineds: [ { targets: [ zzz-beside ], symbols: [ _strlen ] } ]\n");
    inTemp((dir) => {
      const r = runCheck(dir, sentinelSdk(probe), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("zzz-beside x1");
      expect(r.report.indexOf("SDK stub census")).toBeLessThan(r.report.indexOf("RESULT: CLEAR."));
      expect(r.report.match(/RESULT: CLEAR\./g)).toHaveLength(1);
    });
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

  it("executed: malformed census shapes never clear a missing sentinel", () => {
    const shapes = [
      v4("exports: [ { targets: [ arm64-ios ], symbols: [ _strlen ] } ]\n"),
      v4("undefineds:\n  - - targets: [ arm64-ios ]\n    symbols: [ _strlen ]\n"),
      v4("exports:\n  - targets: [ arm64-ios, {targets: [ arm64-ios ]} ]\n    symbols: [ _strlen ]\n"),
    ];
    for (const shape of shapes) {
      inTemp((dir) => {
        const sdk = sentinelSdk(shape);
        sdk["usr/lib/libSystem.B.tbd"] = v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _other ]\n");
        const r = runCheck(dir, sdk, { LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) } });
        expect(r.status, r.text).toBe(1);
        expect(r.report).toContain("SDK parser failure");
        expect(r.report).not.toContain("RESULT: CLEAR");
      });
    }
  });
});
