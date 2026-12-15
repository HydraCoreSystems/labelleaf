import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR26. Both repair25 audits were NOT CLEAR and neither found a false
// CLEAR. The readers still classified the same text differently: a plain key with a tight
// colon before an opener lost its following list or invented placement, plain text in exports
// refused the stub, a block scalar on the line after its key counted its body, flow placement
// under ordinary simple keys was dropped, and a malformed bound was lost between stripping and
// the census. This repair puts every reader on one shared block and flow classification and one
// recovery decision. Fresh spellings stand beside the exact audit shapes so a memorized string
// fix cannot pass. Machinery only, synthetic fixtures only: no runner, real SDK, real IPA,
// archive, or upload is proved here.
const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair26-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair26-sdk-')",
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



const exact = (r: Read, real: string[], tokens: string[] = ["_A"]) => {
  expect(r.ok, r.message).toBe(true);
  expect(r.tokens).toEqual(tokens);
  for (const t of real) expect(blockLine(r), t).toContain(`${t} x1`);
  expect(r.census.join("\n")).not.toContain("zzfake");
};

describe("one shared block and flow classification, repair26", () => {
  it("executed: a plain key runs to its real indicator, tight colon before every opener", () => {
    const cases: Record<string, Sdk> = {
      audit1: one(v4("undefineds:\n  - a:[b: |\n      'u\n    targets: [ tc1 ] # , targets: [ zzfake1 ]\n" + placedA)),
      audit2: one(v4("undefineds:\n  - a:{b: |\n      'u\n    targets: [ tc2 ]\n" + placedA)),
      auditInv: one(v4("undefineds:\n  - a:[b, targets: [ zzfake ]\n    targets: [ realinv ]\n" + placedA)),
      auditInv2: one(v4("undefineds:\n  - a:{b, archs: [ zzfake ]\n    archs: [ realinv2 ]\n" + placedA)),
      auditPlain: one(v4("mystery:\n  a:[b: v\n  targets: [ tcb ]\n  a:{b: v\n  archs: [ tcc ]\n" + placedA)),
      tightKept: one(v4("undefineds:\n  - targets:[ 'a #b', realtight ]\n" + placedA)),
    };
    const keys = ["a:[b", "a:{b", 'a:"b', "a:'b", "a:[b]c", "a:[b,c", "a:?b[c", "a:[b#c",
      "x:[y:{z", "a::[b", "a:[b?c,d#e", "a:{b}c"];
    keys.forEach((k, i) => {
      cases[`s${i}`] = one(v4(`undefineds:\n  - ${k}: |\n      'u zzfake\n      targets: [ zzfake ]\n    targets: [ reals${i} ] # targets: [ zzfake ]\n` + placedA));
      cases[`v${i}`] = one(v4(`mystery:\n  ${k}: v\n  targets: [ realv${i} ]\n` + placedA));
      cases[`f${i}`] = one(v4(`mystery:\n  ${k}: &an >-\n    targets: [ zzfake ]\n  archs: [ realf${i} ]\n` + placedA));
      cases[`n${i}`] = one(v4(`mystery:\n  ${k}:\n    |\n    targets: [ zzfake ]\n  targets: [ realn${i} ]\n` + placedA));
    });
    const got = readSdks(cases);
    exact(got.audit1, ["tc1", "arm64-ios"]); exact(got.audit2, ["tc2"]);
    exact(got.auditInv, ["realinv"]); exact(got.auditInv2, ["realinv2"]);
    exact(got.auditPlain, ["tcb", "tcc"]); exact(got.tightKept, ["realtight"]);
    keys.forEach((_, i) => {
      exact(got[`s${i}`], [`reals${i}`]); exact(got[`v${i}`], [`realv${i}`]);
      exact(got[`f${i}`], [`realf${i}`]); exact(got[`n${i}`], [`realn${i}`]);
    });
  });

  it("executed: plain block text opens nothing in exports or the census", () => {
    const values = ["kestrel[plume", "kestrel {plume", "kestrel 'plume", 'kestrel "plume',
      "a[b{c", "don't [stop", "aa:b[c", "x?y[z", "a]b}c", "aa#bb [cc", "x, y [z", "a:[b"];
    const cases: Record<string, Sdk> = {};
    values.forEach((v, i) => {
      cases[`e${i}`] = one(v4(`exports:\n  - targets: [ arm64-ios ]\n    note: ${v}\n    symbols: [ _A, _B ]\n`));
      cases[`m${i}`] = one(v4(`exports:\n  - targets: [ arm64-ios ]\n    meta:\n      sub: ${v}\n      other: x\n    symbols: [ _A ]\n`));
      cases[`q${i}`] = one(v4(`exports:\n  - targets: [ arm64-ios ]\n    meta:\n      - ${v}\n    symbols: [ _A ]\n`));
      cases[`c${i}`] = one(v4(`mystery:\n  note: ${v}\n  targets: [ realp${i} ]\n` + placedA));
    });
    cases.nestedKey = one(v4("exports:\n  - targets: [ arm64-ios ]\n    meta:\n      a[b: x\n      a:[b: y\n    symbols: [ _A ]\n"));
    cases.multiline = one(v4("exports:\n  - targets: [ arm64-ios ]\n    note: aa [bb\n      cc 'dd {ee\n    symbols: [ _A ]\n"));
    cases.keyColumn = one(v4("exports:\n  - targets: [ arm64-ios ]\n    meta:\n    - aa[bb\n    - cc 'dd\n    symbols: [ _A ]\n"));
    cases.reexport = one(v4("reexports:\n  - targets: [ arm64-ios ]\n    note: a[b 'c\n    symbols: [ _A ]\n"));
    const got = readSdks(cases);
    values.forEach((_, i) => {
      exact(got[`e${i}`], ["arm64-ios"], ["_A", "_B"]); exact(got[`m${i}`], []);
      exact(got[`q${i}`], []); exact(got[`c${i}`], [`realp${i}`]);
    });
    for (const n of ["nestedKey", "multiline", "keyColumn", "reexport"]) exact(got[n], []);
  });

  it("executed: a block scalar on the following line answers to its owner everywhere", () => {
    const headers = ["|", ">", "|-", ">+", "|2", ">2-", "|-2", "&an |", "!t |", "&an !t >-",
      "!t &an |", "!<tag:x,1> |"];
    const cases: Record<string, Sdk> = {
      audit: one(v4("mystery:\n  note:\n    |\n    targets: [ zzfake ]\n  targets: [ znlreal1 ]\n" + placedA)),
      anchorKey: one(v4("mystery:\n  note: &an\n    |\n    targets: [ zzfake ]\n  targets: [ realak ]\n" + placedA)),
      propLine: one(v4("mystery:\n  note:\n    &an\n    |\n    targets: [ zzfake ]\n  targets: [ realpl ]\n" + placedA)),
      propLines: one(v4("mystery:\n  note:\n    !t\n    &an >-\n    targets: [ zzfake ]\n  targets: [ realpl2 ]\n" + placedA)),
      exports: one(v4("exports:\n  - targets: [ arm64-ios ]\n    note:\n      |\n      symbols: [ _zzfake ]\n      'u\n    symbols: [ _A ]\n")),
      exportsOwner: one(v4("exports:\n  - targets: [ arm64-ios ]\n    note:\n    |\n     x\n    symbols: [ _A ]\n")),
      undefineds: one(v4("undefineds:\n  - note:\n      |\n      targets: [ zzfake ]\n    targets: [ realuk ]\n" + placedA)),
      reexported: one(v4("reexported-libraries:\n  - note:\n      >\n      targets: [ zzfake ]\n    targets: [ realre ]\n" + placedA)),
      sequence: one(v4("mystery:\n  targets:\n    - note:\n        |\n        - zzfake\n    - realseq\n" + placedA)),
      quoteBody: one(v4("mystery:\n  note:\n    |\n    'u\n  targets: [ realqb ]\n" + placedA)),
    };
    headers.forEach((h, i) => {
      cases[`h${i}`] = one(v4(`mystery:\n  note:\n    ${h}\n    targets: [ zzfake ]\n    'u\n  targets: [ realh${i} ]\n` + placedA));
      cases[`d${i}`] = one(v4(`undefineds:\n  -\n    ${h}\n    targets: [ zzfake ]\n  - targets: [ reald${i} ]\n` + placedA));
    });
    const got = readSdks(cases);
    exact(got.audit, ["znlreal1"]); exact(got.anchorKey, ["realak"]);
    exact(got.propLine, ["realpl"]); exact(got.propLines, ["realpl2"]);
    exact(got.exports, []); exact(got.exportsOwner, []); exact(got.undefineds, ["realuk"]);
    exact(got.reexported, ["realre"]); exact(got.quoteBody, ["realqb"]);
    expect(got.sequence.ok, got.sequence.message).toBe(true);
    expect(blockLine(got.sequence)).toContain("realseq x1");
    expect(blockLine(got.sequence)).not.toContain("zzfake x1");
    headers.forEach((_, i) => { exact(got[`h${i}`], [`realh${i}`]); exact(got[`d${i}`], [`reald${i}`]); });
  });

  it("executed: flow placement under any valid simple key, joined keys invent nothing", () => {
    const keys = ["a.b", "a,b", "'a b'", '"a b"', "9a", "a b", "a[b]", "a/b", "'a #b'", '"a: b"',
      "a+b", "a@b", "a=b", "a~b", "a*b", "a#b", "a?b", "a:[b]", "'9 x'", "a_b-c.d"];
    const cases: Record<string, Sdk> = {};
    keys.forEach((k, i) => {
      cases[`k${i}`] = one(v4(`mystery:\n  ${k}: {targets: [ realk${i} ]}\n  archs: [ realb${i} ]\n` + placedA));
      cases[`l${i}`] = one(v4(`mystery:\n  ${k}: [ {archs: [ reall${i} ]} ]\n` + placedA));
      cases[`n${i}`] = one(v4(`mystery:\n  ${k}:\n    {targets: [ realnn${i} ]}\n` + placedA));
    });
    ["xtargets", "targetsx", "targets-x", "targets.x", "'targets x'", "targets,x"].forEach((k, i) => {
      cases[`j${i}`] = one(v4(`mystery:\n  ${k}: [ zzfake ]\n  targets: [ realj${i} ]\n` + placedA));
    });
    const got = readSdks(cases);
    keys.forEach((_, i) => {
      exact(got[`k${i}`], [`realk${i}`, `realb${i}`]); exact(got[`l${i}`], [`reall${i}`]);
      exact(got[`n${i}`], [`realnn${i}`]);
    });
    for (let i = 0; i < 6; i++) exact(got[`j${i}`], [`realj${i}`]);
  });

  it("executed: one malformed bound binds stripping, the gate, and the census", () => {
    const openers = ["'aa", '"aa', "[ aa", "{a: 'aa", "[ 'aa", "{a: [ b"];
    const cases: Record<string, Sdk> = {
      audit: one(v4("undefineds:\n  - note: 'aa\nmystery:\n  a[b: |\n    'body\n    targets: [ zzfake ]\n  targets: [ zmb0 ]\n" + placedA)),
      wrappedFlow: one(v4("undefineds:\n  - targets: [ aaa,\nzzz: bbb, realwrap ]\n" + placedA)),
      wrappedQuote: one(v4("mystery:\n  a: 'x\n    # y'\n  targets: [ realwq ]\n" + placedA)),
      shallowerQuote: one(v4("mystery:\n  a: 'x\nzzz: y'\n  targets: [ realwq2 ]\n" + placedA)),
    };
    openers.forEach((o, i) => {
      cases[`s${i}`] = one(v4(`undefineds:\n  - note: ${o}\nmystery:\n  a[b: |\n    'body "x ] }}\n    targets: [ zzfake ]\n  targets: [ realm${i} ]\n` + placedA));
      cases[`n${i}`] = one(v4(`undefineds:\n  - note: ${o}\nmystery:\n  a:\n    |\n    'body ]\n    targets: [ zzfake ]\n  targets: [ realmnl${i} ]\n` + placedA));
      cases[`m${i}`] = one(v4(`mystery:\n  a: ${o}\n  targets: [ realsame${i} ]\n` + placedA));
      cases[`d${i}`] = one(v4(`mystery:\n  - a: ${o}\n  - targets: [ realdash${i} ]\n` + placedA));
    });
    const got = readSdks(cases);
    exact(got.audit, ["zmb0"]); exact(got.wrappedFlow, ["realwrap"]);
    exact(got.wrappedQuote, ["realwq"]); exact(got.shallowerQuote, ["realwq2"]);
    openers.forEach((_, i) => {
      exact(got[`s${i}`], [`realm${i}`]); exact(got[`n${i}`], [`realmnl${i}`]);
      exact(got[`m${i}`], [`realsame${i}`]); exact(got[`d${i}`], [`realdash${i}`]);
    });
  });

  it("executed: depth, rollback, semantics, and refusals preserved", () => {
    const census = readCensus({
      atLimit: `undefineds:\n  - meta: { targets: ${alternating(2047)} }\n` + placedA,
      past: `undefineds:\n  - targets: ${alternating(2048, "targets", "zzz-over")}\n`,
      flat: "undefineds:\n  - targets: [ " +
        Array.from({ length: 271 }, (_, i) => `flat${i}`).join(", ") + " ]\n" + placedA,
    });
    expect(census.atLimit.ok, census.atLimit.message).toBe(true);
    expect(census.atLimit.named).toContain("zzz-deep");
    expect(census.flat.block).toBe(272);
    expect(census.past.ok).toBe(false);
    expect(census.past.message).toContain("more than 4096 levels deep");
    expect(census.past.message).not.toContain("RecursionError");
    const whole: Sdk = { "usr/lib/a.tbd": v4(placedA) };
    const got = readSdks({
      whole,
      past: { ...whole, "usr/lib/b.tbd": v4(`undefineds:\n  - targets: ${alternating(2048, "targets", "zzz-over")}\n`) },
      semantics: one(v4("exports:\n  - targets: [ arm64-ios27.2 ]\n    symbols: [ _A ]\n" +
        "  - targets: [ arm64-ios-simulator ]\n    symbols: [ _sim ]\n" +
        "undefineds:\n  - targets: [ arm64-ios ]\n    symbols: [ _u ]\n")),
      json: one("{ \"tbd-version\": 5 }\n"),
      version5: one("--- !tapi-tbd\ntbd-version: 5\ntargets: [ arm64-ios ]\n...\n"),
      unclosed: one(v4("exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _A\n")),
      unclosedNested: one(v4("exports:\n  - targets: [ arm64-ios ]\n    meta:\n      a: [ x\n    symbols: [ _A ]\n")),
    });
    const owed = got.whole.census.slice(1, -1)
      .map((l) => l.replace("exported symbols loaded:", "exported symbols loaded before the stop:"));
    expect(got.past.ok).toBe(false);
    expect(got.past.census.slice(1)).toEqual(owed);
    expect(got.past.census.join("\n")).not.toContain("zzz-over");
    expect(got.semantics.tokens).toEqual(["_A"]);
    for (const n of ["json", "version5", "unclosed", "unclosedNested"]) {
      expect(got[n].ok, n).toBe(false);
      expect(got[n].message, n).toContain("FAIL CLOSED");
    }
  });

  it("executed: one CLEAR control carrying every family, and missing symbols named", () => {
    const probe = v4(
      "undefineds:\n  - a:[b: |\n      'u zzfake\n    targets: [ zzz-tightkey ]\n" +
      "mystery:\n  note:\n    |\n    targets: [ zzfake ]\n  a.b: {targets: [ zzz-simple ]}\n" +
      "exports:\n  - targets: [ arm64-ios ]\n    note: kestrel[plume 'x\n    symbols: [ _probe ]\n");
    inTemp((dir) => {
      const r = runCheck(dir, sentinelSdk(probe), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("zzz-tightkey x1");
      expect(r.report).toContain("zzz-simple x1");
      expect(r.report).not.toContain("zzfake");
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
});
