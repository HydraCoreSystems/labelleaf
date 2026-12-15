import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR22. Both blind repair21 audits found no false CLEAR path and
// blocked on the bounded census contract: alternating flow lists and mappings still recursed
// per level and lost the census, a dash or tight colon inside a plain key invented placement,
// an explicit flow key with its colon on the next line was omitted, and an anchored block
// scalar in a placement sequence let scalar text invent an entry. This repair reads every
// census flow path through one bounded state machine with whole token key boundaries.
// Machinery only, synthetic fixtures only: no runner, real SDK, real IPA, archive, or upload
// is proved here.

const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair22-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair22-sdk-')",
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

describe("alternating flow is iterative under the one limit", () => {
  it("executed: the audit shapes exact, fresh alternating families, and exactly 4096", () => {
    const got = readCensus({
      // Audit A: 500 repetitions in a targets list, 1,001 containers. Audit B: 600 and
      // 1,000 repetitions in undefineds, 1,201 and 2,001 containers, implicit included.
      auditA: `undefineds:\n  - targets: ${alternating(500)}\n` + placedA,
      auditB: `undefineds: ${alternating(600)}\n` + placedA,
      auditB1000: `undefineds: ${alternating(1000)}\n` + placedA,
      auditBImplicit: "undefineds:\n  - meta: " + "[ targets: ".repeat(600) + "[ zzz-imp ]" + "]".repeat(600) + "\n" + placedA,
      explicitArchs: "undefineds:\n  - meta: " + "[ { ? archs : ".repeat(300) + "[ zzz-exp ]" + " } ]".repeat(300) + "\n" + placedA,
      nonplacementFirst: "undefineds:\n  - meta: " + "[ { a: ".repeat(200) + "{ targets: [ zzz-np ] }" + " } ]".repeat(200) + "\n" + placedA,
      placementFirst: "undefineds:\n  - meta: { targets: [ " + "[ { a: ".repeat(200) + "{ archs: [ zzz-pn ] }" + " } ]".repeat(200) + " ] }\n" + placedA,
      underNonlist: "undefineds:\n  - targets: { inner: " + alternating(150, "archs", "zzz-under") + " }\n" + placedA,
      // Exactly 4096 containers: one mapping around 2,047 pairs and the leaf list, and
      // 4,095 implicit lists around the leaf list.
      atLimit: `undefineds:\n  - meta: { targets: ${alternating(2047)} }\n` + placedA,
      atLimitImplicit: "undefineds:\n  - meta: " + "[ archs: ".repeat(4095) + "[ zzz-imp ]" + "]".repeat(4095) + "\n" + placedA,
      pastAlternating: `undefineds:\n  - targets: ${alternating(2048, "targets", "zzz-over")}\n`,
      pastImplicit: "undefineds:\n  - meta: " + "[ archs: ".repeat(4096) + "[ zzz-over ]" + "]".repeat(4096) + "\n",
      unclosedUnder: "undefineds:\n  - meta: " + "[ { targets: ".repeat(1000) + "\n" + placedA,
      unclosedAtLimit: "undefineds:\n  - meta: " + "[ { targets: ".repeat(2048) + "\n" + placedA,
      unclosedPast: "undefineds:\n  - meta: " + "[ { targets: ".repeat(2049) + "\n",
      mismatched: "undefineds: [ { targets: [ zzz-mismatch } ] ]\n" + placedA,
    });
    for (const [name, leaf, count] of [
      ["auditA", "zzz-deep", 502], ["auditB", "zzz-deep", 601], ["auditB1000", "zzz-deep", 1001],
      ["auditBImplicit", "zzz-imp", 601], ["explicitArchs", "zzz-exp", 301],
      ["nonplacementFirst", "zzz-np", 2], ["placementFirst", "zzz-pn", 3],
      ["atLimit", "zzz-deep", 2049], ["atLimitImplicit", "zzz-imp", 4096],
    ] as const) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].named, name).toContain(leaf);
      expect(got[name].named, name).toContain("arm64-ios");
      expect(got[name].block, name).toBe(count);
    }
    expect(got.underNonlist.named).toContain("zzz-under");
    // Unclosed under and at the limit: bounded, and the following section is given back.
    for (const name of ["unclosedUnder", "unclosedAtLimit"]) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      expect(got[name].named, name).toContain("arm64-ios");
    }
    expect(got.mismatched.ok).toBe(true);
    expect(got.mismatched.named).toContain("zzz-mismatch");
    for (const name of ["pastAlternating", "pastImplicit", "unclosedPast"]) {
      expect(got[name].ok, name).toBe(false);
      expect(got[name].message, name).toContain("FAIL CLOSED");
      expect(got[name].message, name).toContain("more than 4096 levels deep");
      expect(got[name].message, name).not.toContain("RecursionError");
    }
  });

  it("executed: alternating placement in every section, and past the limit the partial census exact", () => {
    const sections = readSdks({
      exports: one(v4(`exports: ${alternating(40, "targets", "zzz-secexp")}\n`)),
      undefineds: one(v4(`undefineds: ${alternating(41, "archs", "zzz-secu")}\n` + placedA)),
      reexported: one(v4(`reexported-libraries: ${alternating(42, "targets", "zzz-secr")}\n` + placedA)),
      unknown: one(v4("undefineds:\n  - mystery: " + alternating(43, "archs", "zzz-seck") + "\n" + placedA)),
    });
    expect(sections.exports.tokens).toEqual([]);
    for (const [name, leaf] of Object.entries({
      exports: "zzz-secexp x1", undefineds: "zzz-secu x1",
      reexported: "zzz-secr x1", unknown: "zzz-seck x1",
    })) {
      expect(sections[name].ok, `${name}: ${sections[name].message}`).toBe(true);
      expect(blockLine(sections[name]), name).toContain(leaf);
    }
    for (const name of ["undefineds", "reexported", "unknown"]) {
      expect(sections[name].tokens, name).toEqual(["_A"]);
    }
    const whole: Sdk = { "usr/lib/a.tbd": v4(placedA) };
    const stops: Record<string, string> = {
      alternating: v4(`undefineds:\n  - targets: ${alternating(2048, "targets", "zzz-over")}\n`),
      implicit: v4("undefineds:\n  - meta: " + "[ archs: ".repeat(4096) + "[ zzz-over ]" + "]".repeat(4096) + "\n"),
      unclosed: v4("undefineds:\n  - meta: " + "[ { targets: ".repeat(2049) + "\n"),
    };
    const cases: Record<string, Sdk> = { whole };
    for (const [name, body] of Object.entries(stops)) cases[name] = { ...whole, "usr/lib/b.tbd": body };
    const got = readSdks(cases);
    const owed = got.whole.census.slice(1, -1)
      .map((l) => l.replace("exported symbols loaded:", "exported symbols loaded before the stop:"));
    for (const name of Object.keys(stops)) {
      expect(got[name].ok, name).toBe(false);
      expect(got[name].message, name).toContain("more than 4096 levels deep");
      expect(got[name].message, name).not.toContain("RecursionError");
      expect(got[name].census[0], name).toContain("SDK stub census, partial:");
      expect(got[name].census.slice(1), name).toEqual(owed);
      expect(got[name].census.join("\n"), name).not.toContain("zzz-over");
    }
  });

  it("executed: under the limit and past it, end to end, the census stands in the report", () => {
    inTemp((dir) => {
      const r = runCheck(dir,
        sentinelSdk(v4(`undefineds:\n  - targets: ${alternating(500)}\n`)), {
          LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
        });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("zzz-deep x1");
      expect(r.report.indexOf("SDK stub census")).toBeLessThan(r.report.indexOf("RESULT: CLEAR."));
      expect(r.report.match(/RESULT: CLEAR\./g)).toHaveLength(1);
      expect(r.report).not.toContain("RecursionError");
    });
    inTemp((dir) => {
      const r = runCheck(dir,
        sentinelSdk(v4(`undefineds:\n  - targets: ${alternating(2048, "targets", "zzz-over")}\n`)), {
          LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
        });
      expect(r.status, r.text).toBe(1);
      expect(r.report).toContain("SDK stub census, partial:");
      expect(r.report.indexOf("SDK stub census, partial:")).toBeLessThan(r.report.indexOf("more than 4096 levels deep"));
      expect(r.report).not.toContain("zzz-over");
      expect(r.report).not.toContain("RESULT: CLEAR");
      expect(r.report).not.toContain("RecursionError");
    });
  });
});

describe("placement keys need real token boundaries", () => {
  it("executed: joined keys invent nothing, every legitimate spelling beside them still reads", () => {
    const got = readSdks({
      auditA: one(v4(
        "undefineds:\n" +
        "  - meta: { foo-targets: [ zzz-fakehyphen ], targets: [ zzz-realhy ] }\n" +
        "  - meta2: [ { install-archs: [ zzz-fakehy2 ] } ]\n" +
        "  - meta3: { foo:targets: [ zzz-fakecolon ] }\n" +
        "  - meta4: [ -targets: [ zzz-fakedash ] ]\n" + placedA)),
      fresh: one(v4(
        "undefineds:\n" +
        "  - meta: { targets-foo: [ fake1 ], archs2: [ fake2 ], x_targets: [ fake3 ]," +
        " pre:archs: [ fake4 ], targets: [ real1 ] }\n" +
        // Repair23: this fixture stated the false repair22 contract that a tight complex
        // key mark invents nothing. In flow context the mark needs no separation, so its
        // list is a real placement list; the joined dash key beside it still invents nothing.
        "  - meta2: [ -archs: [ fake5 ], ?targets: [ real-tight ], { archs: [ real2 ] } ]\n" +
        "  - foo-targets: [ fake7 ]\n  - install-archs: [ fake8 ]\n  - targets: [ real3 ]\n" + placedA)),
      legitimate: one(v4(
        "undefineds:\n" +
        "  - a: [ targets: [ k-start ] ]\n" +
        "  - b: [{targets: [ k-opener ]}, {archs:[k-tight]}]\n" +
        "  - c: [[targets:[k-implicit]], {x: 1, \"archs\" : [k-comma]}]\n" +
        "  - d: [ - targets: [ k-dash ], - - archs: [ k-dashdash ] ]\n" +
        "  - e: { 'targets' : [ k-quoted ], &a archs: !l [ k-anchored ] }\n" +
        "  - f:\n      [ { targets: [ k-nextline ] } ]\n" +
        "  - g: { targets: [ k-dup, k-dup ], targets: [ k-dup ], archs: [ k-dup ] }\n" +
        "  - h: { targets : [ k-spaced ], archs\t: [ k-tab ] }\n" +
        "  - &k targets: [ k-blockanchor ]\n" + placedA)),
    });
    expect(blockLine(got.auditA)).toContain("zzz-realhy x1");
    expect(got.auditA.census.join("\n")).not.toMatch(/zzz-fake/);
    for (const t of ["real1 x1", "real-tight x1", "real2 x1", "real3 x1"]) expect(blockLine(got.fresh), t).toContain(t);
    expect(got.fresh.census.join("\n")).not.toMatch(/fake[1-8]/);
    for (const t of ["k-start", "k-opener", "k-tight", "k-implicit", "k-comma", "k-dash",
      "k-dashdash", "k-quoted", "k-anchored", "k-nextline", "k-spaced", "k-tab", "k-blockanchor"]) {
      expect(blockLine(got.legitimate), t).toContain(`${t} x1`);
    }
    expect(blockLine(got.legitimate)).toContain("k-dup x4");
    for (const [name, r] of Object.entries(got)) expect(r.tokens, name).toEqual(["_A"]);
  });

  it("executed: explicit flow keys, the colon on the next line, tabs, nesting, and a joined key", () => {
    const got = readSdks({
      explicit: one(v4(
        "undefineds:\n" +
        "  - meta: { ? targets\n    : [ zzz-explicit ] }\n" +
        "  - a: { ? targets : [ e-one ] }\n" +
        "  - b: { ?\tarchs\t:\t[ e-tabs ] }\n" +
        "  - c: { ?\n      targets\n      :\n      [ e-breaks ] }\n" +
        "  - d: [ { ? 'archs' : [ e-quoted ] } ]\n" +
        "  - e: { outer: [ { ? targets : [ e-nested ] } ] }\n" +
        "  - f: { ? foo-targets : [ e-fake1 ], ? -archs : [ e-fake2 ], ? targets : [ e-real ] }\n" + placedA)),
    });
    for (const t of ["zzz-explicit", "e-one", "e-tabs", "e-breaks", "e-quoted", "e-nested", "e-real"]) {
      expect(blockLine(got.explicit), t).toContain(`${t} x1`);
    }
    expect(got.explicit.census.join("\n")).not.toContain("e-fake");
    expect(got.explicit.tokens).toEqual(["_A"]);
  });
});

describe("anchored and tagged block scalars invent nothing", () => {
  it("executed: every property order, literal and folded, in a sequence, a note, and a mapping", () => {
    const got = readSdks({
      auditB: one(v4(
        "undefineds:\n  targets:\n    - &a |\n      targets: [ fake-anch ]\n    - real1\n" + placedA)),
      auditBNote: one(v4(
        "undefineds:\n  targets:\n    - note: &a |\n        targets: [ fake-note ]\n    - real2\n" + placedA)),
      sequence: one(v4(
        "undefineds:\n  - targets:\n" +
        "    - |\n      targets: [ fake1 ]\n" +
        "    - >\n      targets: [ fake2 ]\n" +
        "    - !t >-\n      - targets: [ fake3 ]\n      key: [ fake3b ]\n" +
        "    - &a !t |2\n      targets: [ fake4 ]\n" +
        "    - !t &a >+\n      targets: [ fake5 ]\n" +
        "    - !!str &a |-\n      targets: [ fake6 ]\n" +
        "    - real-seq\n    - &r [ real-anchored-list ]\n" + placedA)),
      mapping: one(v4(
        "undefineds:\n" +
        "  - targets:\n      note: &a |\n        archs: [ fake7 ]\n      archs: [ real-map ]\n" +
        "  - note: !t &a >-\n      targets: [ fake8 ]\n    targets: [ real-key ]\n" +
        "  - targets:\n    - note: x\n      note2: &a |\n        - targets: [ fake9 ]\n" +
        "      archs: [ real-rest ]\n    - real-item\n" + placedA)),
    });
    expect(blockLine(got.auditB)).toContain("real1 x1");
    expect(blockLine(got.auditBNote)).toContain("real2 x1");
    for (const t of ["real-seq x1", "real-anchored-list x1"]) expect(blockLine(got.sequence), t).toContain(t);
    for (const t of ["real-map x1", "real-key x1", "real-rest x1", "real-item x1"]) {
      expect(blockLine(got.mapping), t).toContain(t);
    }
    for (const [name, r] of Object.entries(got)) {
      expect(r.census.join("\n"), name).not.toMatch(/fake/);
      expect(r.tokens, name).toEqual(["_A"]);
    }
  });
});

describe("the preserved gate and repair20 and repair21 families", () => {
  it("executed: the counterexamples exact, quotes, dashes, and census shapes load only the placed symbol", () => {
    const got = readSdks({
      auditAExports: one(v4("exports: [ { targets: [ zzz-expflow ], symbols: [ _A ] } ]\n")),
      auditAUndefineds: one(v4("undefineds: [ { targets: [ zzz-undflow ] } ]\n" + placedA)),
      auditAWrapped: one(v4("reexported-libraries: [ { targets: [ zzz-r1,\n zzz-r2 ], libraries: [ /x ] } ]\n" + placedA)),
      auditAUnknown: one(v4("exports:\n  - targets: [ arm64-ios ]\n    meta: [ { archs: [ zzz-other ] } ]\n    symbols: [ _A ]\n")),
      auditBListMap: one(v4("undefineds:\n  - meta: [ { targets: [ zzz-listmap ] } ]\n" + placedA)),
      quotedScalar: one(v4("exports:\n  - targets: [ arm64-ios ]\n    other: { note: 'targets: [ fake-scalar ]' }\n    symbols: [ _A ]\n")),
      dashTabWrapped: one(v4(
        "undefineds:\n  - - targets: [ zzz-dashdash ]\n  -\ttargets: [ zzz-tabdash ]\n" +
        "  - targets: [ aaa,\nzzz: bbb, ccc-keep ]\n" + placedA)),
      quotes: one(v4(
        "undefineds:\n  - meta: [ {note: \"a \\\" targets: [ fake-dq ]\", 'targets': [ 'q,comma'," +
        " \"q]bracket\", '{q-brace}', \"a\\\"b\", 'c''d', zzz-real ]}, {note: 'it''s targets: [ fake-sq ]'} ]\n" + placedA)),
      censusArm: one(v4("exports: [ { targets: [ arm64-ios ], symbols: [ _P ] } ]\n")),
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
    })) {
      expect(got[name].ok, `${name}: ${got[name].message}`).toBe(true);
      for (const t of want) expect(blockLine(got[name]), `${name} ${t}`).toContain(t);
    }
    expect(got.quotedScalar.census.join("\n")).not.toContain("fake-scalar");
    expect(got.quotes.census.join("\n")).not.toContain("fake-");
    expect(blockLine(got.quotes)).toContain("c'd");
    for (const name of ["auditAUndefineds", "auditAWrapped", "auditAUnknown", "auditBListMap",
      "quotedScalar", "dashTabWrapped", "quotes"]) {
      expect(got[name].tokens, name).toEqual(["_A"]);
    }
  });

  it("executed: one CLEAR control, the sentinel failures, and every missing symbol named", () => {
    const probe = v4("undefineds: [ { targets: [ zzz-beside ], symbols: [ _strlen ] } ]\n");
    inTemp((dir) => {
      const r = runCheck(dir, sentinelSdk(probe), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(0);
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
