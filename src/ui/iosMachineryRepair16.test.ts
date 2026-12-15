import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR16. The December 15, 2026 run 49492310126 archived, exported, and
// passed identity and bundle checks, then the symbol gate ran 58 minutes with no output shown
// into the 75 minute job timeout, and no IPA was kept. The cause proved from the code is the
// stub flow scan: a wrapped symbols list was re-joined and re-scanned from its first character,
// one Python function call per character, on every continuation line, so a list cost its lines
// times its length. Measured on synthetic tapi lists, 500, 1000, and 2000 symbols handed the
// scanner 1,346,850, 5,371,017, and 21,387,350 characters. What the runner itself was doing
// minute by minute is not proved and is not claimed; plain print into a pipe is block buffered,
// which alone can hide every progress line until a check ends. Repair16 reads each value once
// with the same grammar and the same refusals, flushes progress, bounds every tool and the
// whole check so expiry fails closed with a report, keeps the exact ungated IPA for diagnosis
// before the gate, and leaves upload gated on the CLEAR report and the hash file re-run.
// Synthetic fixtures only: no runner, real SDK, real IPA, archive, or upload is proved here.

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
const lineOf = (needle: string) => wlines.findIndex((l) => l.includes(needle));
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
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair16-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const plist =
  '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>' +
  "<key>CFBundleExecutable</key><string>LabelLeaf</string>" +
  "<key>CFBundleIdentifier</key><string>com.gatheringmoss.labelleaf</string>" +
  "<key>UIDeviceFamily</key><array><integer>1</integer></array></dict></plist>\n";

/** A tapi shaped stub whose one symbols list wraps three long symbols to a line, the shape
 * that cost the old scanner its lines times its length. */
function bigStub(n: number, extra = ""): string {
  const syms = Array.from({ length: n }, (_, i) => `_sdk_${String(i).padStart(7, "0")}_some_longish_name`);
  const rows: string[] = [];
  for (let i = 0; i < n; i += 3) rows.push(syms.slice(i, i + 3).join(", ") + (i + 3 < n ? "," : ""));
  return (
    "--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\ninstall-name: '/usr/lib/libBig.dylib'\n" +
    `exports:\n  - targets: [ arm64-ios ]\n    symbols: [ ${rows.join("\n            ")} ]\n${extra}...\n`
  );
}

function runSymbols(
  dir: string,
  opts: { sdk?: string; defined?: string; undefined?: string; nmBody?: string; extraArgs?: string[] } = {},
) {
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
  const defined = opts.defined ??
    Array.from({ length: 60_000 }, (_, i) => `0000000100000000 (__TEXT,__text) external _def_${i}`).join("\n") + "\n";
  writeFileSync(join(nmDir, "defined"), defined);
  writeFileSync(join(nmDir, "undefined"), opts.undefined ??
    "         (undefined) external _sdk_0079999_some_longish_name (from libBig)\n" +
    "         (undefined) external _def_59999 (from Foo)\n");
  writeFileSync(join(bin, "file"),
    '#!/usr/bin/env bash\ncase "$*" in *LabelLeaf.app/LabelLeaf|*Foo.framework/Foo) echo "Mach-O 64-bit arm64" ;; *) echo data ;; esac\n',
    { mode: 0o755 });
  writeFileSync(join(bin, "nm"), opts.nmBody ??
    '#!/usr/bin/env bash\ncase "$*" in *"-g -U"*) cat "$NM_DIR/defined" ;; *) cat "$NM_DIR/undefined" ;; esac\n',
    { mode: 0o755 });
  if (opts.sdk !== "") {
    writeFileSync(join(sdk, "libBig.tbd"), opts.sdk ?? bigStub(80_000));
    writeFileSync(join(sdk, "Sentinels.tbd"), SENTINEL_STUB);
  }
  const report = join(dir, "symbol-check.txt");
  const r = spawnSync("python3",
    [join(ROOT, "scripts", "check_ipa_symbols.py"), ipa, "--sdk", sdk, "--report", report, ...(opts.extraArgs ?? [])],
    { encoding: "utf8", timeout: 60_000, maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, NM_DIR: nmDir, PATH: `${bin}:${process.env.PATH ?? ""}` } });
  return { status: r.status, text: `${r.stdout ?? ""}${r.stderr ?? ""}`,
           report: existsSync(report) ? readFileSync(report, "utf8") : "" };
}

describe("the symbol gate reads a real scale list once, whole", () => {
  it("executed: an 80,000 symbol wrapped stub list and 60,000 defined symbols clear inside the spawn bound", () => {
    inTemp((dir) => {
      const r = runSymbols(dir);
      expect(r.status, r.text).toBe(0);
      // 80,000 from the big list and five from the sentinel stub: three symbols and the
      // NSString class and metaclass.
      expect(r.report).toContain("SDK exported symbols loaded: 80005");
      expect(r.report).toContain("RESULT: CLEAR.");
      expect(r.text).toContain("progress: defined symbols");
    });
  });

  it("executed: one symbol missing from that same large list still fails, named", () => {
    inTemp((dir) => {
      const r = runSymbols(dir, {
        undefined: "         (undefined) external _sdk_0080000_some_longish_name (from libBig)\n",
      });
      expect(r.status).toBe(1);
      expect(r.report).toContain("_sdk_0080000_some_longish_name");
      expect(r.report).toContain("UNRESOLVED");
    });
  });

  it("executed: a named shipped binary that does not define the symbol fails at scale", () => {
    inTemp((dir) => {
      const r = runSymbols(dir, {
        undefined: "         (undefined) external _sdk_0000001_some_longish_name (from Foo)\n",
      });
      expect(r.status).toBe(1);
      expect(r.report).toContain("named shipped binary does not define it");
    });
  });

  it("executed: quoted entries, a comment list, and an unclosed value keep their old answers", () => {
    inTemp((dir) => {
      const sdk = bigStub(30,
        "  - targets: [ arm64-ios ]\n    symbols: [ '_quo,ted', \"_brack[et]\", '_it''s' ] # [ _comment_only ]\n");
      const ok = runSymbols(dir, { sdk,
        undefined: "         (undefined) external _quo,ted (from libBig)\n" });
      expect(ok.status, ok.text).toBe(0);
    });
    inTemp((dir) => {
      const sdk = bigStub(30) + "";
      const r = runSymbols(dir, { sdk: sdk.replace(" ]\n...", "\n..."),
        undefined: "         (undefined) external _sdk_0000001_some_longish_name (from libBig)\n" });
      expect(r.status).toBe(1);
      expect(r.report).toContain("FAIL CLOSED");
    });
  });
});

describe("time bounds fail closed, never pass", () => {
  const helper = (code: string) => spawnSync("python3", ["-c", [
    "import importlib.util, sys",
    `spec = importlib.util.spec_from_file_location("symbols", ${JSON.stringify(join(ROOT, "scripts", "check_ipa_symbols.py"))})`,
    "mod = importlib.util.module_from_spec(spec)", "spec.loader.exec_module(mod)", code,
  ].join("\n")], { encoding: "utf8", timeout: 60_000 });

  it("executed: a tool past its bound fails closed, and no spelling lengthens or removes the bound", () => {
    const slow = helper("mod.run(['python3', '-c', 'import time; time.sleep(30)'], timeout=0.2)");
    expect(slow.status).not.toBe(0);
    expect(`${slow.stdout}${slow.stderr}`).toContain("a timed out tool read nothing and clears nothing");
    for (const bad of ["0", "-1", "99999", "float('inf')", "float('nan')", "True", "None"]) {
      const r = helper(`mod.run(['python3', '-c', 'pass'], timeout=${bad})`);
      expect(r.status, bad).not.toBe(0);
      expect(`${r.stdout}${r.stderr}`).toContain("FAIL CLOSED");
    }
    const missing = helper("mod.run(['labelleaf-no-such-tool-16'])");
    expect(missing.status).not.toBe(0);
    expect(`${missing.stdout}${missing.stderr}`).toContain("could not be run at all");
  });

  it("executed: the whole check past its deadline fails with a report, and a longer deadline is refused", () => {
    inTemp((dir) => {
      const r = runSymbols(dir, { sdk: bigStub(30), extraArgs: ["--deadline-seconds", "0.000001"],
        undefined: "         (undefined) external _sdk_0000001_some_longish_name (from libBig)\n" });
      expect(r.status).toBe(1);
      expect(r.report).toContain("ran past its overall time bound");
      expect(r.report).not.toContain("RESULT: CLEAR");
    });
    inTemp((dir) => {
      const r = runSymbols(dir, { sdk: bigStub(30), extraArgs: ["--deadline-seconds", "99999"] });
      expect(r.status).toBe(1);
      expect(r.text).toContain("FAIL CLOSED");
    });
  });

  it("executed: a failing tool, an empty SDK, and empty nm output each fail closed", () => {
    inTemp((dir) => {
      const r = runSymbols(dir, { sdk: bigStub(30), nmBody: "#!/usr/bin/env bash\necho broken >&2\nexit 7\n" });
      expect(r.status).toBe(1); expect(r.report).toContain("nm exited 7");
    });
    inTemp((dir) => {
      const r = runSymbols(dir, { sdk: "" });
      expect(r.status).toBe(1); expect(r.report).toContain("SDK parser failure"); expect(r.report).toContain("no text stubs");
    });
    inTemp((dir) => {
      const r = runSymbols(dir, { sdk: bigStub(30), defined: "" });
      expect(r.status).toBe(1); expect(r.report).toContain("FAIL CLOSED");
    });
  });

  // Repair27: a lone opening quote is an unterminated scalar and reads open. The old whole
  // text answer read it closed from its last character, the same false edge that refused a
  // wrapped scalar ending a line in doubled or escaped quote text. Every other case stands.
  it("executed: the flow scanner answers the edge spellings, lone opening quote open", () => {
    const r = helper([
      "cases = {'': False, '[': True, '[ _a ]': False, \"'open\": True, \"'a''b'\": False,",
      " '\"a\\\\\\\\\"b\"': False, '\"trailing\\\\\\\\': True, \"don't [ x ]\": False,",
      " '[ { ]': True, ']': False, \"'\" : True, '\"': True}",
      "bad = [t for t, want in cases.items() if mod._flow_open(t) is not want]",
      "print('bad', bad)",
    ].join("\n"));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("bad []");
  });
});

describe("the ungated IPA is kept, and upload stays gated", () => {
  it("orders the ungated copy before the gate and the gated record and upload after it", () => {
    expect(lineOf("Keep the ungated diagnosis IPA")).toBeLessThan(lineOf("Symbol check on the finished IPA (gate)"));
    expect(lineOf("Symbol check on the finished IPA (gate)")).toBeLessThan(lineOf("Write the hash file"));
    expect(lineOf("Write the hash file")).toBeLessThan(lineOf("Save the exact IPA"));
    expect(lineOf("Save the exact IPA")).toBeLessThan(lineOf("- name: Upload to App Store Connect"));
    const keep = step("Keep the ungated diagnosis IPA");
    expect(keep).toContain("UNGATED-DIAGNOSIS-ONLY");
    expect(keep).toContain("if-no-files-found: error");
    expect(keep).toContain("retention-days: 7");
    expect(step("Symbol check on the finished IPA (gate)")).toContain("timeout-minutes: 25");
    expect(step("Symbol check on the finished IPA (gate)")).toContain("python3 -u scripts/check_ipa_symbols.py");
    expect(step("Upload build logs on failure")).toContain("if: failure() || cancelled()");
    expect(step("Upload to App Store Connect")).toContain("if: inputs.upload");
  });

  it("executed: the ungated step marks and hashes the exact bytes, and refuses a missing IPA", () => {
    inTemp((dir) => {
      writeFileSync(join(dir, "LabelLeaf.ipa"), "fake ipa bytes\n");
      const r = runStep("Mark and hash the ungated IPA before the symbol gate", dir, { RUNNER_TEMP: dir });
      expect(r.status, r.text).toBe(0);
      expect(readFileSync(join(dir, "ungated", "UNGATED-DIAGNOSIS-ONLY.txt"), "utf8"))
        .toContain("NEVER UPLOAD THIS COPY");
      const sha = createHash("sha256").update("fake ipa bytes\n").digest("hex");
      expect(readFileSync(join(dir, "ungated", "UNGATED-SHA256SUMS.txt"), "utf8"))
        .toContain(`${sha}  LabelLeaf.ipa`);
    });
    inTemp((dir) => {
      expect(runStep("Mark and hash the ungated IPA before the symbol gate", dir, { RUNNER_TEMP: dir }).status).toBe(1);
    });
  });

  it("executed: upload refuses a failed gate and a swapped IPA, and runs only on CLEAR bytes", () => {
    const fixture = (dir: string, report: string) => {
      mkdirSync(join(dir, "report"), { recursive: true });
      mkdirSync(join(dir, "bin"), { recursive: true });
      writeFileSync(join(dir, "LabelLeaf.ipa"), "fake ipa bytes\n");
      writeFileSync(join(dir, "report", "symbol-check.txt"), report);
      const sha = (t: string) => createHash("sha256").update(t).digest("hex");
      writeFileSync(join(dir, "report", "SHA256SUMS.txt"),
        `${sha("fake ipa bytes\n")}  LabelLeaf.ipa\n${sha(report)}  report/symbol-check.txt\n`);
      writeFileSync(join(dir, "bin", "xcrun"), "#!/usr/bin/env bash\necho stub altool ran\n", { mode: 0o755 });
      return { RUNNER_TEMP: dir, IPA_PATH: join(dir, "LabelLeaf.ipa"), HOME: dir,
        PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
        ASC_API_KEY_P8_BASE64: Buffer.from("synthetic").toString("base64"),
        ASC_KEY_ID: "SYNTHETIC", ASC_ISSUER_ID: "synthetic" };
    };
    inTemp((dir) => {
      const r = runStep("Upload to App Store Connect", dir, fixture(dir, "RESULT: FAIL CLOSED. no\n"));
      expect(r.status).toBe(1);
      expect(r.text).toContain("did not clear");
      expect(r.text).not.toContain("stub altool ran");
    });
    inTemp((dir) => {
      const env = fixture(dir, "RESULT: CLEAR. Every strong undefined symbol resolves.\n");
      writeFileSync(join(dir, "LabelLeaf.ipa"), "swapped bytes\n");
      const r = runStep("Upload to App Store Connect", dir, env);
      expect(r.status).not.toBe(0);
      expect(r.text).not.toContain("stub altool ran");
    });
    inTemp((dir) => {
      const r = runStep("Upload to App Store Connect", dir,
        fixture(dir, "RESULT: CLEAR. Every strong undefined symbol resolves.\n"));
      expect(r.status, r.text).toBe(0);
      expect(r.text).toContain("stub altool ran");
    });
  });
});
