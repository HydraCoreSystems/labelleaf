import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR27. Repair26 Audit A was NOT CLEAR and Audit B was CLEAR in its own
// cases, and neither found a false CLEAR. A valid wrapped quoted scalar in placed exports
// refused the whole stub when a line ended in doubled single quote text or escaped double
// quote text, because openness read the previous character instead of quote state itself.
// This repair puts that one decision in the shared flow context: a pending single quote may
// have closed, and every other set quote state is still inside its scalar. Fresh spellings
// and positions stand beside the exact audit shapes so a memorized string fix cannot pass.
// Machinery only, synthetic fixtures only: no runner, real SDK, real IPA, archive, or upload
// is proved here.
const ROOT = join(__dirname, "..", "..");
const SCRIPT = join(ROOT, "scripts", "check_ipa_symbols.py");
function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair27-"));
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
  "    sdk = tempfile.mkdtemp(prefix='labelleaf-repair27-sdk-')",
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

const put = (prefix: string, lines: string[], indent: number) =>
  prefix + lines[0] + "\n" + lines.slice(1).map((x) => " ".repeat(indent) + x + "\n").join("");
const SINGLE = ["'a ''q''", "b'"];
const DOUBLE = ['"a \\"q\\"', 'b"'];

describe("quote openness from quote state itself, repair27", () => {
  it("executed: the exact audit shapes and every position, both quote kinds", () => {
    const cases: Record<string, Sdk> = {
      auditSingle: one(v4("exports:\n  - targets: [ arm64-ios ]\n    note: 'a ''q''\n      b'\n    symbols: [ _placedZ ]\n")),
      auditDouble: one(v4('exports:\n  - targets: [ arm64-ios ]\n    note: "a \\"q\\"\n      b"\n    symbols: [ _placedZ ]\n')),
      auditReexports: one(v4("reexports:\n  - targets: [ arm64-ios ]\n    note: 'a ''q''\n      b'\n    symbols: [ _placedZ ]\n")),
      auditHash: one(v4("exports:\n  - targets: [ arm64-ios ]\n    note: 'a ''q''\n      # b'\n    symbols: [ _placedZ ]\n")),
    };
    const reals: Record<string, string[]> = {};
    for (const [n, sc] of [["s", SINGLE], ["d", DOUBLE]] as Array<[string, string[]]>) {
      const add = (name: string, body: string, real: string[] = []) => {
        cases[n + name] = one(v4(body)); reals[n + name] = real;
      };
      add("re", "reexports:\n  - targets: [ arm64-ios ]\n" + put("    note: ", sc, 6) + "    symbols: [ _A ]\n");
      add("nested", "exports:\n  - targets: [ arm64-ios ]\n    meta:\n" + put("      sub: ", sc, 8) + "    symbols: [ _A ]\n");
      add("nseq", "exports:\n  - targets: [ arm64-ios ]\n    meta:\n" + put("      - ", sc, 8) + "    symbols: [ _A ]\n");
      add("keycol", "exports:\n  - targets: [ arm64-ios ]\n    meta:\n" + put("    - ", sc, 6) + "    symbols: [ _A ]\n");
      add("census", "mystery:\n" + put("  note: ", sc, 4) + `  targets: [ real${n}c ]\n` + placedA, [`real${n}c`]);
      add("undef", "undefineds:\n" + put("  - note: ", sc, 6) + `    targets: [ real${n}u ]\n` + placedA, [`real${n}u`]);
      add("seq", "mystery:\n  targets:\n" + put("    - ", sc, 6) + `    - real${n}seq\n` + placedA, [`real${n}seq`]);
      add("anchor", "mystery:\n" + put("  note: &an ", sc, 4) + `  targets: [ real${n}a ]\n` + placedA, [`real${n}a`]);
      add("tag", "mystery:\n" + put("  note: !t ", sc, 4) + `  targets: [ real${n}t ]\n` + placedA, [`real${n}t`]);
      add("verbatim", "mystery:\n" + put("  note: !<tag:x,1> ", sc, 4) + `  targets: [ real${n}v ]\n` + placedA, [`real${n}v`]);
      add("anchnest", "exports:\n  - targets: [ arm64-ios ]\n    meta:\n" + put("      sub: &an !t ", sc, 8) + "    symbols: [ _A ]\n");
      add("flow", "exports:\n  - targets: [ arm64-ios ]\n" + put("    note: [ ", [sc[0], sc[1] + " ]"], 6) + "    symbols: [ _A ]\n");
      add("flowmap", "exports:\n  - targets: [ arm64-ios ]\n" + put("    note: {x: ", [sc[0], sc[1] + "}"], 6) + "    symbols: [ _A ]\n");
      add("following", "exports:\n  - targets: [ arm64-ios ]\n    note:\n" + put("      ", sc, 6) + "    symbols: [ _A ]\n");
      add("top", put("note: ", sc, 2) + placedA);
      add("dashcensus", "mystery:\n" + put("  - ", sc, 4) + `  - targets: [ real${n}dc ]\n` + placedA, [`real${n}dc`]);
      cases[n + "crlf"] = one(v4("exports:\n  - targets: [ arm64-ios ]\n" + put("    note: ", sc, 6) +
        "    symbols: [ _A ]\n").replace(/\n/g, "\r\n"));
      reals[n + "crlf"] = [];
    }
    const got = readSdks(cases);
    for (const n of ["auditSingle", "auditDouble", "auditReexports", "auditHash"]) {
      exact(got[n], ["arm64-ios"], ["_placedZ"]);
    }
    for (const [n, real] of Object.entries(reals)) exact(got[n], real);
  });

  it("executed: fresh wrapped spellings, true closes, and real comments", () => {
    const fresh: string[][] = [
      ["'a ''", "c ''", "d'"], ['"a \\"', 'c \\"', 'd"'], ["'", "b'"], ['"', 'b"'], ["'".repeat(3), "b'"],
      ['"a\\\\\\"', 'b"'], ["'a\\''", "b'"], ['"a\\\\ \\"', 'b"'],
      ["'a ''", "# targets: [ zzfake ] {x} \" b'"], ['"a \\"', "# targets: [ zzfake ] {x} ' b\""],
      ["'a ''", "# zzfake ''", "b' # targets: [ zzfake ]"],
      ['"a \\"', 'b" # targets: [ zzfake ]'],
      ["'a"+"'".repeat(4), "b'"], ['"a\\"\\"', 'b"'], ["'a ''", "", "b'"], ['"a \\"', "", 'b"'],
      ['"a\\', 'b"'], ["'a ''", "] } , : ? - ''", "b'"], ['"a \\"', '] } , : ? - \\"', 'b"'],
    ];
    const closed = ["'a'", '"a"', "''", '""', "'".repeat(4), '"a\\\\"',
      "'a' # targets: [ zzfake ]", '"a\\\\" # targets: [ zzfake ]',
      "'a '' b' # zzfake", '"a \\" b" # zzfake'];
    const cases: Record<string, Sdk> = {
      flowClose: one(v4("exports:\n  - targets: [ arm64-ios ]\n    note: [ 'a ''\n      ] b' ]\n    symbols: [ _A ]\n")),
      explicitFlow: one(v4("mystery:\n  a: { ? 'k ''\n    b': 1, targets: [ realexp ] }\n" + placedA)),
      propsLine: one(v4("mystery:\n  note:\n    &an\n    'a ''\n    b'\n  targets: [ realprops ]\n" + placedA)),
      seqMap: one(v4("mystery:\n  targets:\n    - note: 'a ''\n        b'\n    - realseqmap\n" + placedA)),
    };
    fresh.forEach((sc, i) => {
      cases[`f${i}`] = one(v4("exports:\n  - targets: [ arm64-ios ]\n" + put("    note: ", sc, 6) + "    symbols: [ _A ]\n"));
      cases[`fc${i}`] = one(v4("mystery:\n" + put("  note: ", sc, 4) + `  targets: [ realfc${i} ]\n` + placedA));
      cases[`fn${i}`] = one(v4("exports:\n  - targets: [ arm64-ios ]\n    meta:\n" + put("      - ", sc, 8) + "    symbols: [ _A ]\n"));
    });
    closed.forEach((sc, i) => {
      cases[`c${i}`] = one(v4(`exports:\n  - targets: [ arm64-ios ]\n    note: ${sc}\n    symbols: [ _A ]\n`));
      cases[`cc${i}`] = one(v4(`mystery:\n  note: ${sc}\n  targets: [ realcc${i} ]\n` + placedA));
      cases[`deeper${i}`] = one(v4(`exports:\n  - targets: [ arm64-ios ]\n    note: ${sc.split(" #")[0]}\n      junk\n    symbols: [ _A ]\n`));
    });
    const got = readSdks(cases);
    exact(got.flowClose, []); exact(got.explicitFlow, ["realexp"]);
    exact(got.propsLine, ["realprops"]); exact(got.seqMap, ["realseqmap"]);
    fresh.forEach((_, i) => { exact(got[`f${i}`], []); exact(got[`fc${i}`], [`realfc${i}`]); exact(got[`fn${i}`], []); });
    closed.forEach((_, i) => {
      exact(got[`c${i}`], []); exact(got[`cc${i}`], [`realcc${i}`]);
      expect(got[`deeper${i}`].ok, `deeper${i}`).toBe(false);
      expect(got[`deeper${i}`].message).toContain("FAIL CLOSED");
    });
  });

  it("executed: malformed unclosed shapes keep the one shared recovery bound", () => {
    const openers = ["'x ''", '"x \\"', "'", '"', "[ 'x ''", '{a: "x \\"', "'x", "[ x"];
    const cases: Record<string, Sdk> = {
      unclosedExports: one(v4("exports:\n  - targets: [ arm64-ios ]\n    note: 'x ''\n    symbols: [ _A ]\n")),
      unclosedExports2: one(v4('exports:\n  - targets: [ arm64-ios ]\n    note: "x \\"\n    symbols: [ _A ]\n')),
      unclosedNested: one(v4("exports:\n  - targets: [ arm64-ios ]\n    meta:\n      a: 'x ''\n    symbols: [ _A ]\n")),
      json: one("{ \"tbd-version\": 5 }\n"),
      version5: one("--- !tapi-tbd\ntbd-version: 5\ntargets: [ arm64-ios ]\n...\n"),
    };
    openers.forEach((o, i) => {
      cases[`m${i}`] = one(v4(`mystery:\n  a: ${o}\n  targets: [ realm${i} ]\n` + placedA));
      cases[`md${i}`] = one(v4(`mystery:\n  - a: ${o}\n  - targets: [ realmd${i} ]\n` + placedA));
      cases[`mb${i}`] = one(v4(`undefineds:\n  - note: ${o}\nmystery:\n  a[b: |\n    'body "x ] }}\n    targets: [ zzfake ]\n  targets: [ realmb${i} ]\n` + placedA));
      cases[`mn${i}`] = one(v4(`undefineds:\n  - note: ${o}\nmystery:\n  a:\n    |\n    'body ]\n    targets: [ zzfake ]\n  targets: [ realmn${i} ]\n` + placedA));
    });
    const got = readSdks(cases);
    openers.forEach((_, i) => {
      exact(got[`m${i}`], [`realm${i}`]); exact(got[`md${i}`], [`realmd${i}`]);
      exact(got[`mb${i}`], [`realmb${i}`]); exact(got[`mn${i}`], [`realmn${i}`]);
    });
    for (const n of ["unclosedExports", "unclosedExports2", "unclosedNested", "json", "version5"]) {
      expect(got[n].ok, n).toBe(false);
      expect(got[n].message, n).toContain("FAIL CLOSED");
    }
  });

  it("executed: depth, rollback, and semantics preserved", () => {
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
    });
    const owed = got.whole.census.slice(1, -1)
      .map((l) => l.replace("exported symbols loaded:", "exported symbols loaded before the stop:"));
    expect(got.past.ok).toBe(false);
    expect(got.past.census.slice(1)).toEqual(owed);
    expect(got.past.census.join("\n")).not.toContain("zzz-over");
    expect(got.semantics.tokens).toEqual(["_A"]);
  });

  it("executed: one CLEAR control carrying both quote kinds, and missing symbols named", () => {
    const probe = v4(
      "mystery:\n  note: 'a ''\n    # targets: [ zzfake ] b'\n  targets: [ zzz-quote ]\n" +
      'exports:\n  - targets: [ arm64-ios ]\n    note: \'a \'\'q\'\'\n      b\'\n' +
      '    other: "a \\"q\\"\n      b"\n    symbols: [ _probe ]\n');
    inTemp((dir) => {
      const r = runCheck(dir, sentinelSdk(probe), {
        LabelLeaf: { defined: def("_main"), undefined: und(...SENTINEL_REFS) },
      });
      expect(r.status, r.text).toBe(0);
      expect(r.report).toContain("zzz-quote x1");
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
