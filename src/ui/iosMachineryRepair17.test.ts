import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR17. The repair16 audits executed the hole this round closes: the
// overall deadline was read only before files, binaries, stubs, and tools, so a final nm that
// slept past the deadline and then returned valid resolving output exited 0 with RESULT:
// CLEAR. Repair17 caps every tool timeout at the time remaining, launches no tool with none
// remaining, reads the deadline again after every tool returns, after extraction, after each
// file, binary, and stub phase, and immediately before CLEAR and before any success return,
// and a failure report carries no CLEAR line. Beside it, the cheap audit items: upload
// requires exactly one result line, CLEAR, with no FAIL and no UNRESOLVED; the hash step
// re-runs the ungated hash against the IPA present after the gate; and an invalid deadline
// spelling writes its failure report where the report path is known. Synthetic fixtures only:
// no runner, real SDK, real IPA, archive, or upload is proved here.

const ROOT = join(__dirname, "..", "..");
// Repair19: the checker now requires the sentinel symbols every real iPhoneOS SDK exports
// (_objc_msgSend, _strlen, _swift_once, _OBJC_CLASS_$_NSString) before it resolves any app
// symbol, and stops as an SDK parser failure without them. Every fixture SDK meant to load
// carries them in a stub of their own, so each case below still fails or clears for its own
// reason, never for a missing sentinel. An SDK meant to be empty stays empty.
const SENTINEL_STUB =
  "--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\ninstall-name: '/usr/lib/libSentinels.dylib'\n" +
  "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _objc_msgSend, _strlen, _swift_once ]\n" +
  "    objc-classes: [ NSString ]\n...\n";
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
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair17-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

const plist =
  '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>' +
  "<key>CFBundleExecutable</key><string>LabelLeaf</string>" +
  "<key>CFBundleIdentifier</key><string>com.gatheringmoss.labelleaf</string>" +
  "<key>UIDeviceFamily</key><array><integer>1</integer></array></dict></plist>\n";
const stub =
  "--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\ninstall-name: '/usr/lib/libBig.dylib'\n" +
  "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _sdk_1 ]\n...\n";

/** Two binaries. Frameworks/Foo sorts before LabelLeaf, so the LabelLeaf undefined nm is the
 * final tool call of the whole check, the exact audit shape. */
function fixture(dir: string, nmBody?: string) {
  const entries: Record<string, string> = {
    "Payload/LabelLeaf.app/Info.plist": plist,
    "Payload/LabelLeaf.app/LabelLeaf": "synthetic executable\n",
    "Payload/LabelLeaf.app/Frameworks/Foo.framework/Foo": "synthetic framework\n",
  };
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
  writeFileSync(join(nmDir, "defined"), "0000000100000000 (__TEXT,__text) external _def_1\n");
  writeFileSync(join(nmDir, "undefined"), "         (undefined) external _sdk_1 (from libBig)\n");
  writeFileSync(join(bin, "file"),
    '#!/usr/bin/env bash\ncase "$*" in *LabelLeaf.app/LabelLeaf|*Foo.framework/Foo) echo "Mach-O 64-bit arm64" ;; *) echo data ;; esac\n',
    { mode: 0o755 });
  writeFileSync(join(bin, "nm"), nmBody ??
    '#!/usr/bin/env bash\ncase "$*" in *"-g -U"*) cat "$NM_DIR/defined" ;; *) cat "$NM_DIR/undefined" ;; esac\n',
    { mode: 0o755 });
  writeFileSync(join(sdk, "libBig.tbd"), stub);
  writeFileSync(join(sdk, "Sentinels.tbd"), SENTINEL_STUB);
  return { ipa, sdk, nmDir, report: join(dir, "symbol-check.txt"),
    env: { ...process.env, NM_DIR: nmDir, PATH: `${bin}:${process.env.PATH ?? ""}` } };
}
function runSymbols(dir: string, extraArgs: string[] = [], nmBody?: string) {
  const f = fixture(dir, nmBody);
  const started = Date.now();
  const r = spawnSync("python3",
    [join(ROOT, "scripts", "check_ipa_symbols.py"), f.ipa, "--sdk", f.sdk, "--report", f.report, ...extraArgs],
    { encoding: "utf8", timeout: 120_000, env: f.env });
  return { ...f, status: r.status, elapsed: (Date.now() - started) / 1000,
    text: `${r.stdout ?? ""}${r.stderr ?? ""}`,
    reportText: existsSync(f.report) ? readFileSync(f.report, "utf8") : "" };
}
const helper = (code: string, env: NodeJS.ProcessEnv = process.env) =>
  spawnSync("python3", ["-c", [
    "import importlib.util, sys, time",
    `spec = importlib.util.spec_from_file_location("symbols", ${JSON.stringify(join(ROOT, "scripts", "check_ipa_symbols.py"))})`,
    "mod = importlib.util.module_from_spec(spec)", "spec.loader.exec_module(mod)", code,
  ].join("\n")], { encoding: "utf8", timeout: 120_000, env });

describe("the deadline is a hard wall, never a checkpoint into CLEAR", () => {
  it("executed: the honest small fixture still clears, so the failures below are the clock", () => {
    inTemp((dir) => {
      const r = runSymbols(dir);
      expect(r.status, r.text).toBe(0);
      expect(r.reportText).toContain("RESULT: CLEAR.");
    });
  });

  it("executed: a final nm sleeping past the deadline fails with a report, never CLEAR", () => {
    inTemp((dir) => {
      // The audit case, with room for a loaded machine to reach the final tool: deadline 20
      // seconds, the final undefined nm sleeps 60 and would then return valid resolving
      // output. Capped at the time remaining, it is ended at the deadline, not at 60.
      const r = runSymbols(dir, ["--deadline-seconds", "20"],
        '#!/usr/bin/env bash\ncase "$*" in\n' +
        ' *"-g -U"*) cat "$NM_DIR/defined" ;;\n' +
        ' *LabelLeaf.app/LabelLeaf) touch "$NM_DIR/final-started"; sleep 60; cat "$NM_DIR/undefined" ;;\n' +
        ' *) cat "$NM_DIR/undefined" ;;\nesac\n');
      expect(existsSync(join(r.nmDir, "final-started")), r.text).toBe(true);
      expect(r.status, r.text).toBe(1);
      expect(r.reportText).toContain("FAIL CLOSED");
      expect(r.reportText).not.toContain("RESULT: CLEAR");
      expect(r.elapsed).toBeLessThan(45);
    });
  });

  it("executed: a tool timeout is capped at the time remaining, and no time remaining launches nothing", () => {
    const capped = helper([
      "mod._STATE['deadline'] = time.monotonic() + 0.8",
      "started = time.monotonic()",
      "try:",
      "    mod.run(['python3', '-c', 'import time; time.sleep(60)'], timeout=180)",
      "    print('RETURNED')",
      "except SystemExit as err:",
      "    print('refused', err)",
      "print('elapsed', round(time.monotonic() - started, 2))",
    ].join("\n"));
    expect(capped.status, capped.stderr).toBe(0);
    expect(capped.stdout).toContain("a timed out tool read nothing and clears nothing");
    expect(capped.stdout).not.toContain("RETURNED");
    expect(Number(/elapsed ([\d.]+)/.exec(capped.stdout)?.[1])).toBeLessThan(10);
    inTemp((dir) => {
      const marker = join(dir, "launched");
      const r = helper([
        "mod._STATE['deadline'] = time.monotonic() - 1",
        "try:",
        `    mod.run(['python3', '-c', ${JSON.stringify(`open(${JSON.stringify(marker)}, 'w').close()`)}])`,
        "    print('RETURNED')",
        "except SystemExit as err:",
        "    print('refused', err)",
      ].join("\n"));
      expect(r.stdout).toContain("ran past its overall time bound");
      expect(r.stdout).not.toContain("RETURNED");
      expect(existsSync(marker)).toBe(false);
    });
  });

  it("executed: a valid tool answer arriving after the deadline is refused on return", () => {
    // The cap ends an ordinary slow tool first, so the after return read is proved with the
    // tool runner returning valid output late, the race the cap alone cannot name.
    const r = helper([
      "from types import SimpleNamespace",
      "def late(*args, **kwargs):",
      "    time.sleep(0.9)",
      "    return SimpleNamespace(returncode=0, stdout='late-ok', stderr='')",
      "mod.subprocess.run = late",
      "mod._STATE['deadline'] = time.monotonic() + 0.3",
      "try:",
      "    print('RETURNED', mod.run(['nm']))",
      "except SystemExit as err:",
      "    print('refused', err)",
    ].join("\n"));
    expect(r.stdout).toContain("ran past its overall time bound at after nm returned");
    expect(r.stdout).not.toContain("RETURNED");
  });

  it("executed: the deadline crossing inside the last stub parse fails, tokens and all", () => {
    inTemp((dir) => {
      writeFileSync(join(dir, "libBig.tbd"), stub);
      const r = helper([
        "original = mod._strip_stub_comments",
        "def slow(text):",
        "    time.sleep(0.9)",
        "    return original(text)",
        "mod._strip_stub_comments = slow",
        "mod._STATE['deadline'] = time.monotonic() + 0.3",
        "try:",
        `    print('RETURNED', mod.sdk_tokens(${JSON.stringify(dir)}))`,
        "except SystemExit as err:",
        "    print('refused', err)",
      ].join("\n"));
      expect(r.stdout).toContain("ran past its overall time bound at after reading SDK stub 1");
      expect(r.stdout).not.toContain("RETURNED");
    });
  });

  it("executed: the deadline crossing in the last resolution phase leaves a failure report, no CLEAR", () => {
    inTemp((dir) => {
      const f = fixture(dir);
      const r = helper([
        "original = mod.parse_undefined",
        "calls = []",
        "def slow(text, path=None):",
        "    calls.append(1)",
        "    if len(calls) == 2:",
        "        time.sleep(max(0.0, mod._STATE['deadline'] - time.monotonic()) + 0.5)",
        "    return original(text, path)",
        "mod.parse_undefined = slow",
        `sys.argv = ['check', ${JSON.stringify(f.ipa)}, '--sdk', ${JSON.stringify(f.sdk)}, ` +
          `'--report', ${JSON.stringify(f.report)}, '--deadline-seconds', '12']`,
        "print('exit', mod.main())",
      ].join("\n"), f.env);
      expect(r.stdout, r.stderr).toContain("exit 1");
      const report = readFileSync(f.report, "utf8");
      expect(report).toContain("FAIL CLOSED");
      expect(report).not.toContain("RESULT: CLEAR");
    });
  });

  it("executed: every invalid deadline spelling fails with its report file written", () => {
    for (const bad of ["abc", "0x10", "", "0", "-1", "99999", "inf", "-inf", "nan", "1e309", "1200.0001"]) {
      inTemp((dir) => {
        const r = runSymbols(dir, ["--deadline-seconds", bad]);
        expect(r.status, bad).toBe(1);
        expect(r.reportText, bad).toContain("RESULT: FAIL CLOSED.");
        expect(r.reportText, bad).not.toContain("RESULT: CLEAR");
      });
    }
  });
});

describe("the workflow guards the report and the bytes", () => {
  it("executed: upload refuses mixed, doubled, and unresolved reports, and runs only on one CLEAR", () => {
    const make = (dir: string, report: string) => {
      mkdirSync(join(dir, "report"), { recursive: true });
      mkdirSync(join(dir, "bin"), { recursive: true });
      writeFileSync(join(dir, "LabelLeaf.ipa"), "fake ipa bytes\n");
      writeFileSync(join(dir, "report", "symbol-check.txt"), report);
      // The hash file is regenerated over the report in every case, the isolated audit shape:
      // the report read itself has to refuse, not a stale hash.
      writeFileSync(join(dir, "report", "SHA256SUMS.txt"),
        `${sha("fake ipa bytes\n")}  LabelLeaf.ipa\n${sha(report)}  report/symbol-check.txt\n`);
      writeFileSync(join(dir, "bin", "xcrun"), "#!/usr/bin/env bash\necho stub altool ran\n", { mode: 0o755 });
      return { RUNNER_TEMP: dir, IPA_PATH: join(dir, "LabelLeaf.ipa"), HOME: dir,
        PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
        ASC_API_KEY_P8_BASE64: Buffer.from("synthetic").toString("base64"),
        ASC_KEY_ID: "SYNTHETIC", ASC_ISSUER_ID: "synthetic" };
    };
    const clear = "RESULT: CLEAR. Every strong undefined symbol resolves.\n";
    for (const bad of [
      clear + "RESULT: FAIL CLOSED. See the failure above.\n",
      "FAIL CLOSED: nm did not finish\n" + clear,
      clear + "UNRESOLVED (1): the loader would refuse.\n",
      clear + clear,
      clear + "RESULT: something else.\n",
      "UNRESOLVED (1): the loader would refuse.\n",
    ]) {
      inTemp((dir) => {
        const r = runStep("Upload to App Store Connect", dir, make(dir, bad));
        expect(r.status, bad).toBe(1);
        expect(r.text).toContain("did not clear");
        expect(r.text).not.toContain("stub altool ran");
        expect(existsSync(join(dir, ".appstoreconnect"))).toBe(false);
      });
    }
    inTemp((dir) => {
      const r = runStep("Upload to App Store Connect", dir, make(dir, "IPA: x\n" + clear));
      expect(r.status, r.text).toBe(0);
      expect(r.text).toContain("stub altool ran");
    });
  });

  it("executed: an IPA mutated between the ungated save and the hash fails the hash step", () => {
    const reports = ["expo-versions.txt", "identity.txt", "bundle-check.txt", "symbol-check.txt",
      "source-check.txt", "typecheck.txt", "tests.txt", "tests-summary.md", "tests-gate.txt",
      "signing-scope.txt", "signing-scope.log", "device-family.txt"];
    const make = (dir: string, ungated: string | null) => {
      mkdirSync(join(dir, "report"), { recursive: true });
      for (const name of reports) writeFileSync(join(dir, "report", name), `${name} contents\n`);
      writeFileSync(join(dir, "LabelLeaf.ipa"), "fake ipa bytes\n");
      if (ungated !== null) {
        mkdirSync(join(dir, "ungated"), { recursive: true });
        writeFileSync(join(dir, "ungated", "UNGATED-SHA256SUMS.txt"), ungated);
      }
      return { RUNNER_TEMP: dir, GITHUB_STEP_SUMMARY: join(dir, "summary.md") };
    };
    const honest = `${sha("fake ipa bytes\n")}  LabelLeaf.ipa\n`;
    inTemp((dir) => {
      const r = runStep("Write the hash file beside the IPA", dir, make(dir, honest));
      expect(r.status, r.text).toBe(0);
      expect(readFileSync(join(dir, "report", "SHA256SUMS.txt"), "utf8")).toContain(honest.trim());
    });
    inTemp((dir) => {
      // The ungated hash names the bytes before the gate; the IPA present now is other bytes.
      const env = make(dir, `${sha("the bytes the gate was given\n")}  LabelLeaf.ipa\n`);
      const r = runStep("Write the hash file beside the IPA", dir, env);
      expect(r.status).not.toBe(0);
      expect(existsSync(join(dir, "report", "SHA256SUMS.txt"))).toBe(false);
    });
    for (const bad of [null, "", honest + honest, `${sha("fake ipa bytes\n")}  report/symbol-check.txt\n`,
      "not a hash line\n"]) {
      inTemp((dir) => {
        const r = runStep("Write the hash file beside the IPA", dir, make(dir, bad));
        expect(r.status, String(bad)).not.toBe(0);
        expect(existsSync(join(dir, "report", "SHA256SUMS.txt"))).toBe(false);
      });
    }
  });
});
