import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { screenProblems } from "../../scripts/screenshot-gate";
import { judgeBundles } from "../../scripts/ipa-bundle-gate";
import { scopeSigning, signingReport } from "../../scripts/ios-signing-scope";

// Explicit generous timeout, never the default: these executed machinery tests are the
// production gate, and a busy runner must not fail a correct build on wall clock. Spawned
// stubs carry 60 second bounds of their own, so a hung stub still fails.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR4 ADVERSARIAL CASES. Delayed producers through the exact workflow
// and capture shell, legal isa spellings and stray lines through the signing parser, real
// IPA shaped zips through the symbol CLI with stub file and nm tools, and hand made dumps
// through the screenshot rules. Synthetic fixtures only. Nothing here builds, signs,
// dispatches, or proves a runner, a real IPA, a real dump, OCR, or a looked at picture.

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
const read = (...p: string[]) => readFileSync(join(ROOT, ...p), "utf8");

function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair4-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function stubPath(dir: string, stubs: Record<string, string>): string {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  for (const [name, body] of Object.entries(stubs)) {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  }
  return `${bin}:${process.env.PATH ?? ""}`;
}

/** The shell of one workflow step's run block, dedented, exactly as the runner receives it. */
function runScript(workflow: string, title: string): string {
  const lines = workflow.split("\n");
  const start = lines.findIndex((l) => l.trim() === `- name: ${title}`);
  expect(start, `no step named ${title}`).toBeGreaterThan(-1);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^      - name: /.test(lines[i])) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start, end);
  const at = body.findIndex((l) => l.trim() === "run: |");
  const out: string[] = [];
  for (const line of body.slice(at + 1)) {
    if (line.trim() === "") out.push("");
    else if (line.startsWith("          ")) out.push(line.slice(10));
    else break;
  }
  return out.join("\n");
}

describe("no early closing pipe under pipefail", () => {
  // A producer that keeps writing after a pause: head or grep -q would have closed the
  // pipe by then, and pipefail would read SIGPIPE, exit 141, on a correct step.
  const slowXcode = 'echo "Xcode 27.0"; sleep 0.3; echo "Build version FAKE"; sleep 0.1; echo "more"';

  for (const name of ["ios-build.yml", "ios-simulator-screenshots.yml"]) {
    it(`executed: ${name} Xcode selection survives a delayed second line, never 141`, () => {
      inTemp((dir) => {
        const script = runScript(read(".github", "workflows", name), "Select newest stable Xcode on the image");
        const r = spawnSync("bash", ["-c", script], {
          cwd: dir,
          encoding: "utf8",
          timeout: 60_000,
          env: {
            ...process.env,
            PATH: stubPath(dir, {
              ls: 'printf "%s\\n" /Applications/Xcode_27.2.app',
              sudo: "exit 0",
              xcodebuild: slowXcode,
            }),
            GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
          },
        });
        expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      });
    });
  }

  it("executed: alive() sees a running app early in a long delayed listing", () => {
    inTemp((dir) => {
      const shots = read("scripts", "ios-simulator-shots.sh");
      const start = shots.indexOf("alive() {");
      const fn = shots.slice(start, shots.indexOf("\n}\n", start) + 3);
      const script = `set -euo pipefail\nUDID=STUB\nBUNDLE_ID=com.gatheringmoss.labelleaf\n${fn}\nalive\n`;
      const listing =
        'echo "123 0 com.gatheringmoss.labelleaf"; sleep 0.3; ' +
        'for i in $(seq 1 200); do echo "$i 0 com.example.other$i"; done';
      const r = spawnSync("bash", ["-c", script], {
        cwd: dir,
        encoding: "utf8",
        timeout: 60_000,
        env: { ...process.env, PATH: stubPath(dir, { xcrun: listing }) },
      });
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      expect(r.stdout).toContain("running: com.gatheringmoss.labelleaf");
      // And an absent app still fails, so capturing the list did not make it vacuous.
      const absent = spawnSync("bash", ["-c", script], {
        cwd: dir,
        encoding: "utf8",
        timeout: 60_000,
        env: { ...process.env, PATH: stubPath(join(dir, "b"), { xcrun: 'echo "1 0 com.example.other"' }) },
      });
      expect(absent.status).toBe(1);
    });
  });

  it("no iOS workflow or script pipes into head or grep -q", () => {
    for (const rel of [
      [".github", "workflows", "ios-build.yml"],
      [".github", "workflows", "ios-simulator-screenshots.yml"],
      ["scripts", "ios-simulator-shots.sh"],
      ["scripts", "ios-simulator-boot.sh"],
      ["scripts", "ios-source-verify.sh"],
      ["scripts", "run-test-gate.sh"],
    ]) {
      expect(read(...rel), rel.join("/")).not.toMatch(/\|\s*(head\b|grep\s+-q|grep\s+-m)/);
    }
  });
});

// Signing fixtures, Xcode shape.
const APP = "com.gatheringmoss.labelleaf";
const OPTS = { bundleId: APP, profile: "LabelLeaf App Store", team: "TEAM123456" };
interface Cfg { id: string; name: string; bundle?: string; extra?: string; isa?: string }
const DEBUG: Cfg = { id: "AAAAAAAAAAAAAAAAAAAA0001", name: "Debug", bundle: APP };
const RELEASE: Cfg = { id: "AAAAAAAAAAAAAAAAAAAA0002", name: "Release", bundle: APP };
const PKG: Cfg = { id: "BBBBBBBBBBBBBBBBBBBB0002", name: "Release", bundle: "org.cocoapods.ExpoIap" };
const block = (c: Cfg) =>
  `\n\t\t${c.id} /* ${c.name} */ = {\n\t\t\t${c.isa ?? "isa = XCBuildConfiguration;"}\n\t\t\tbuildSettings = {\n` +
  `\t\t\t\tCODE_SIGN_STYLE = Automatic;${c.extra ? `\n\t\t\t\t${c.extra}` : ""}` +
  `${c.bundle ? `\n\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = "${c.bundle}";` : ""}\n\t\t\t};\n\t\t\tname = ${c.name};\n\t\t};`;
const project = (configs: Cfg[] = [DEBUG, RELEASE, PKG]) =>
  `{\n\tobjects = {\n/* Begin XCBuildConfiguration section */${configs.map(block).join("")}\n/* End XCBuildConfiguration section */\n\t};\n}\n`;
// The generated form itself, used here only where it still refuses: a foreign bundle block, a
// block outside the section, a stray line outside any block, and an unplaceable isa spelling.
const CONDITIONAL = '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Development";';

describe("the signing parser sees or refuses every isa shape", () => {
  it("a trailing comment or tight spacing on the isa line cannot hide a conditional key", () => {
    for (const isa of ["isa = XCBuildConfiguration; /* cfg */", "isa=XCBuildConfiguration;", "isa  =  XCBuildConfiguration ; // cfg"]) {
      const bad = { ...PKG, isa, extra: CONDITIONAL };
      expect(() => scopeSigning(project([DEBUG, RELEASE, bad]), OPTS), isa).toThrow(/conditional signing key/);
    }
  });

  it("clean blocks in those spellings parse and are cleared, so comments alone do not refuse", () => {
    const ok = { ...PKG, isa: "isa=XCBuildConfiguration; /* cfg */", extra: 'CODE_SIGN_IDENTITY = "Apple Development";' };
    const result = scopeSigning(project([DEBUG, RELEASE, ok]), OPTS);
    expect(result.cleared.map((c) => c.id)).toEqual([PKG.id]);
    expect(result.text).not.toContain("Apple Development");
  });

  it("a block outside the section in any isa spelling refuses; a comment naming the class does not", () => {
    for (const isa of ["isa = XCBuildConfiguration; /* cfg */", "isa=XCBuildConfiguration;"]) {
      const outside = `${project()}${block({ ...PKG, id: "CCCCCCCCCCCCCCCCCCCC0001", isa, extra: CONDITIONAL })}\n`;
      expect(() => scopeSigning(outside, OPTS), isa).toThrow(/outside the one/);
    }
    // A comment naming the class is a comment since repair5; code naming it still refuses.
    expect(scopeSigning(`${project()}/* XCBuildConfiguration note */\n`, OPTS).signed.length).toBe(2);
  });

  it("a stray watched line inside the section but outside any parsed block refuses", () => {
    const stray = project().replace(
      "/* End XCBuildConfiguration section */",
      `\t\t\t\t${CONDITIONAL}\n/* End XCBuildConfiguration section */`,
    );
    expect(() => scopeSigning(stray, OPTS)).toThrow(/could not be parsed; refusing to edit/);
    const plain = project().replace(
      "/* Begin XCBuildConfiguration section */",
      "/* Begin XCBuildConfiguration section */\n\t\t\t\tDEVELOPMENT_TEAM = TEAM123456;",
    );
    expect(() => scopeSigning(plain, OPTS)).toThrow(/could not be parsed/);
  });

  it("an isa spelling the pattern refuses still fails closed, never invisible", () => {
    for (const isa of ['isa = "XCBuildConfiguration";', "isa = XCBuildConfiguration", "isa = XCBuildConfiguration; name = X;"]) {
      const bad = { ...PKG, isa, extra: CONDITIONAL };
      expect(() => scopeSigning(project([DEBUG, RELEASE, bad]), OPTS), isa).toThrow(/refusing to edit/);
    }
  });

  it("base configuration files are counted and named unread, never claimed read", () => {
    const withBase = project().replace(
      "\t\t\tbuildSettings = {",
      "\t\t\tbaseConfigurationReference = EEEEEEEEEEEEEEEEEEEE0001 /* Pods-LabelLeaf.debug.xcconfig */;\n\t\t\tbuildSettings = {",
    );
    const result = scopeSigning(withBase, OPTS);
    expect(result.baseConfigurationReferences).toBe(1);
    const report = signingReport("project.pbxproj", result, OPTS);
    expect(report).toContain("base configuration files: UNREAD. 1 baseConfigurationReference");
    expect(report).toContain("no xcconfig was opened");
  });

  it("a comment only line naming a guarded key is a comment, since repair5", () => {
    const ok = { ...PKG, extra: "/* CODE_SIGN_IDENTITY lives elsewhere */" };
    expect(scopeSigning(project([DEBUG, RELEASE, ok]), OPTS).signed.length).toBe(2);
  });
});

// Screenshot identity.
type Extra = Record<string, unknown>;
const el = (text: string, y: number, extra: Extra = {}): Extra => ({
  AXLabel: text,
  role: "static text",
  frame: { x: 16, y, width: 343, height: 28 },
  ...extra,
});
const dumpOf = (elements: Extra[]): string =>
  JSON.stringify([{ AXLabel: "LabelLeaf", role: "application", frame: { x: 0, y: 0, width: 375, height: 667 } }, ...elements]);
const TOP = [el("LabelLeaf Unlimited", 90), el("Every feature works the same, free or not.", 190)];
const DOWN = el("The store could not be reached. Your labels and your count are safe.", 260);

describe("screenshot identity, repair4 cases", () => {
  it("copies of one conglomerate satisfy nothing, same frame, other frames, or reworded", () => {
    const words = "LabelLeaf Unlimited Every feature works the same The store could not be reached";
    expect(screenProblems("03-paywall-top", dumpOf([el(words, 200), el(words, 200), el(words, 200)])).length).toBeGreaterThan(0);
    expect(screenProblems("03-paywall-top", dumpOf([el(words, 100), el(words, 200), el(words, 300)])).length).toBeGreaterThan(0);
    expect(
      screenProblems("03-paywall-top", dumpOf([el(words, 100), el(`${words} x`, 200), el(`${words} y`, 300)])).length,
    ).toBeGreaterThan(0);
    // Distinct words reused at one exact frame are no screen either.
    expect(screenProblems("03-paywall-top", dumpOf([el("LabelLeaf Unlimited", 200), el("Every feature works the same", 200), DOWN])).length).toBeGreaterThan(0);
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, DOWN]))).toEqual([]);
  });

  it("hidden in string or numeric shape, and dim opacity, satisfy nothing", () => {
    for (const extra of [
      { hidden: "true" }, { hidden: 1 }, { AXHidden: 1 }, { AXHidden: "true" },
      { isHidden: "yes" }, { visible: "false" }, { visible: 0 },
      { opacity: 0.01 }, { opacity: 0.43 }, { alpha: 0.01 }, { opacity: "0.01" },
    ]) {
      expect(screenProblems("03-paywall-top", dumpOf([...TOP, { ...DOWN, ...extra }])).length, JSON.stringify(extra)).toBeGreaterThan(0);
    }
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, { ...DOWN, opacity: 1 }]))).toEqual([]);
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, { ...DOWN, hidden: "false" }]))).toEqual([]);
  });

  it("a zero size or offscreen prompt or alert fails closed; a hidden one does not trip", () => {
    const zero = { AXLabel: "Don't Allow", role: "button", frame: { x: 16, y: 300, width: 0, height: 0 } };
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, DOWN, zero])).some((p) => p.includes("system prompt"))).toBe(true);
    const off = el("Don't Allow", 2000);
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, DOWN, off])).length).toBeGreaterThan(0);
    const alert = { AXLabel: "Something", role: "alert", frame: { x: 0, y: 0, width: 0, height: 0 } };
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, DOWN, alert])).length).toBeGreaterThan(0);
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, DOWN, { ...zero, hidden: "true" }]))).toEqual([]);
  });

  it("the price line is a currency shape in place, never any digit before the period", () => {
    const plan = (line: string) => dumpOf([...TOP, el(line, 300), el("Choose Monthly", 360)]);
    for (const line of ["24 hours before a month ends", "3 features refreshed a month", "9 abc a month", "9 a month", "store price a month"]) {
      expect(screenProblems("03-paywall-top", plan(line)).length, line).toBeGreaterThan(0);
    }
    // A synthetic fixture shape only: no app price or store answer is claimed, and a
    // three letter code must be a real currency code, which repair5 fixtures probe.
    expect(screenProblems("03-paywall-top", plan("CHF 9 a month"))).toEqual([]);
    expect(screenProblems("03-paywall-top", plan("9,99 CHF a month"))).toEqual([]);
  });
});

// Symbol and bundle CLI fixtures.
const plist = (executable = "LabelLeaf", family = "<integer>1</integer>") =>
  '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>' +
  `<key>CFBundleExecutable</key><string>${executable}</string>` +
  "<key>CFBundleIdentifier</key><string>com.gatheringmoss.labelleaf</string>" +
  `<key>UIDeviceFamily</key><array>${family}</array></dict></plist>\n`;
const GOOD: Record<string, number | string> = {
  "Payload/LabelLeaf.app/main.jsbundle": 100_000,
  "Payload/LabelLeaf.app/Info.plist": plist(),
  "Payload/LabelLeaf.app/LabelLeaf": "synthetic executable\n",
};

function makeIpa(dir: string, entries: Record<string, number | string>): string {
  const stage = join(dir, "stage");
  for (const [name, body] of Object.entries(entries)) {
    mkdirSync(dirname(join(stage, name)), { recursive: true });
    writeFileSync(join(stage, name), typeof body === "number" ? Buffer.alloc(body, 65) : body);
  }
  const ipa = join(dir, "LabelLeaf.ipa");
  const code = [
    "import sys, zipfile",
    "stage, ipa, names = sys.argv[1], sys.argv[2], sys.argv[3:]",
    "z = zipfile.ZipFile(ipa, 'w')",
    "for n in names: z.write(stage + '/' + n, n)",
    "z.close()",
  ].join("\n");
  const made = spawnSync("python3", ["-c", code, stage, ipa, ...Object.keys(entries)], { encoding: "utf8", timeout: 60_000 });
  expect(made.status, made.stderr).toBe(0);
  return ipa;
}

const defined = (sym: string) => `0000000100000000 (__TEXT,__text) external ${sym}\n`;
const SDK_GOOD =
  "archs: [ arm64, arm64e ]\nplatform: ios\nexports:\n  - archs: [ arm64 ]\n" +
  "    symbols: [ _system_thing, _flat_thing ]\n    objc-classes: [ NSString ]\n";

function runSymbols(
  dir: string,
  entries: Record<string, number | string>,
  nm: Record<string, { defined: string; undefined: string }>,
  sdkBody = SDK_GOOD,
) {
  const nmDir = join(dir, "nm");
  mkdirSync(nmDir, { recursive: true });
  for (const [name, body] of Object.entries(nm)) {
    writeFileSync(join(nmDir, `${name}.defined`), body.defined);
    writeFileSync(join(nmDir, `${name}.undefined`), body.undefined);
  }
  const sdk = join(dir, "sdk");
  mkdirSync(sdk, { recursive: true });
  writeFileSync(join(sdk, "libSystem.tbd"), sdkBody);
  if (sdkBody) writeFileSync(join(sdk, "Sentinels.tbd"), SENTINEL_STUB);
  const report = join(dir, "symbol-check.txt");
  const r = spawnSync("python3", [join(ROOT, "scripts", "check_ipa_symbols.py"), makeIpa(dir, entries), "--sdk", sdk, "--report", report], {
    encoding: "utf8",
    timeout: 60_000,
    env: {
      ...process.env,
      NM_DIR: nmDir,
      PATH: stubPath(dir, {
        file: 'for last in "$@"; do :; done\ncase "$last" in */LabelLeaf|*/Foo|*/Bar) echo "Mach-O 64-bit arm64" ;; *) echo data ;; esac',
        nm: 'for last in "$@"; do :; done\nbase=$(basename "$last")\ncase "$*" in *"-g -U"*) cat "$NM_DIR/$base.defined" ;; *) cat "$NM_DIR/$base.undefined" ;; esac',
      }),
    },
  });
  return { status: r.status, text: `${r.stdout ?? ""}${r.stderr ?? ""}`, report };
}
const one = (undefined: string, def = "_main") => ({ LabelLeaf: { defined: defined(def), undefined } });

describe("the symbol CLI resolves every strong reference it counts", () => {
  it("executed: flat, dynamic, system, and Objective C class references resolve and pass", () => {
    inTemp((dir) => {
      const r = runSymbols(dir, GOOD, one(
        "         (undefined) external _system_thing (from libSystem)\n" +
        "         (undefined) external _flat_thing (flat namespace)\n" +
        "         (undefined) external _main (dynamically looked up)\n" +
        "         (undefined) external _OBJC_CLASS_$_NSString (from Foundation)\n",
      ));
      expect(r.status, r.text).toBe(0);
      expect(r.text).toContain("each resolved, none skipped: 2");
      expect(r.text).toContain("CFBundleExecutable LabelLeaf");
    });
  });

  it("executed: an unresolved flat namespace or dynamically looked up symbol never clears", () => {
    for (const note of ["flat namespace", "dynamically looked up"]) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(`         (undefined) external _noSuchSymbolXYZ (${note})\n`));
        expect(r.status, r.text).toBe(1);
        expect(r.text).toContain("UNRESOLVED");
        expect(r.text).not.toContain("RESULT: CLEAR");
      });
    }
  });

  it("executed: a symbol in a different shipped binary than the one named fails", () => {
    inTemp((dir) => {
      const entries = {
        ...GOOD,
        "Payload/LabelLeaf.app/Frameworks/Foo.framework/Foo": "x\n",
        "Payload/LabelLeaf.app/Frameworks/Bar.framework/Bar": "x\n",
      };
      const sys = "         (undefined) external _system_thing (from libSystem)\n";
      const r = runSymbols(dir, entries, {
        LabelLeaf: { defined: defined("_main"), undefined: "         (undefined) external _fooFunc (from Bar)\n" },
        Foo: { defined: defined("_fooFunc"), undefined: sys },
        Bar: { defined: defined("_barFunc"), undefined: sys },
      });
      expect(r.status, r.text).toBe(1);
      expect(r.text).toContain("named shipped binary does not define it");
    });
  });

  it("executed: a named system symbol defined only in the app, and SDK words that are no export, fail", () => {
    inTemp((dir) => {
      const r = runSymbols(dir, GOOD, one("         (undefined) external _main (from Foundation)\n"));
      expect(r.status, r.text).toBe(1);
    });
    // arm64 is an architecture word in the stub, NSCommentOnly below sits outside any class list,
    // _x86_only is exported for another architecture, _undef_only is the stub's own undefined.
    const sdk =
      "exports:\n  - archs: [ arm64 ]\n    symbols: [ _system_thing ]\n" +
      "  - archs: [ x86_64 ]\n    symbols: [ _x86_only ]\n" +
      "undefineds:\n  - archs: [ arm64 ]\n    symbols: [ _undef_only ]\n# NSCommentOnly\n";
    // Repair19: the bare class name was NSString until NSString became a sentinel every
    // loading fixture exports; a class name of its own keeps the case what it was.
    for (const sym of ["arm64", "_OBJC_CLASS_$_NSCommentOnly", "_x86_only", "_undef_only"]) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(`         (undefined) external ${sym} (from libSystem)\n`), sdk);
        expect(r.status, `${sym}: ${r.text}`).toBe(1);
        expect(r.text).not.toContain("RESULT: CLEAR");
      });
    }
  });

  it("executed: the finished plist binds executable and family; .APP counts, .appex does not", () => {
    const sys = one("         (undefined) external _system_thing (from libSystem)\n");
    inTemp((dir) => {
      const r = runSymbols(dir, { ...GOOD, "Payload/LabelLeaf.app/Info.plist": plist("Other") }, sys);
      expect(r.status, r.text).toBe(1);
      expect(r.text).toContain("CFBundleExecutable is 'Other'");
    });
    for (const family of ["<integer>1</integer><integer>2</integer>", "<string>1</string>", "<true/>"]) {
      inTemp((dir) => {
        const r = runSymbols(dir, { ...GOOD, "Payload/LabelLeaf.app/Info.plist": plist("LabelLeaf", family) }, sys);
        expect(r.status, r.text).toBe(1);
        expect(r.text).toContain("UIDeviceFamily");
      });
    }
    inTemp((dir) => {
      const r = runSymbols(dir, { ...GOOD, "Payload/LabelLeaf.app/Info.plist": "not a plist\n" }, sys);
      expect(r.status, r.text).toBe(1);
    });
    inTemp((dir) => {
      const r = runSymbols(dir, { ...GOOD, "Payload/Other.APP/Info.plist": "x\n" }, sys);
      expect(r.status, r.text).toBe(1);
      expect(r.text).toContain("exactly one app");
    });
    inTemp((dir) => {
      const r = runSymbols(dir, { ...GOOD, "Payload/LabelLeaf.app/PlugIns/Share.appex/Info.plist": "x\n" }, sys);
      expect(r.status, r.text).toBe(0);
    });
  });

  it("executed: unrecognized nm output still leaves a report file", () => {
    inTemp((dir) => {
      const r = runSymbols(dir, GOOD, { LabelLeaf: { defined: "totally unrecognized\n", undefined: "x\n" } });
      expect(r.status).toBe(1);
      expect(existsSync(r.report)).toBe(true);
      expect(readFileSync(r.report, "utf8")).toContain("FAIL CLOSED");
      expect(readFileSync(r.report, "utf8")).not.toContain("RESULT: CLEAR");
    });
  });

  it("the bundle judge counts .APP as an app and allows a nested .appex", () => {
    const entries = Object.entries(GOOD).map(([name, body]) => ({ name, size: typeof body === "number" ? body : body.length }));
    expect(judgeBundles(entries, 100_000, { kind: "ipa" }).problems).toEqual([]);
    expect(judgeBundles([...entries, { name: "Payload/Other.APP/Info.plist", size: 5 }], 100_000, { kind: "ipa" }).problems.length).toBeGreaterThan(0);
    expect(
      judgeBundles([...entries, { name: "Payload/LabelLeaf.app/PlugIns/Share.appex/Info.plist", size: 5 }], 100_000, { kind: "ipa" }).problems,
    ).toEqual([]);
  });

  it("the build workflow binds the finished executable and family and hashes the record", () => {
    const workflow = read(".github", "workflows", "ios-build.yml");
    expect(workflow).toContain("Print CFBundleExecutable");
    expect(workflow).toContain('test "$EXECUTABLE" = "LabelLeaf"');
    expect(workflow).toContain('scripts/ios-device-family.ts --plist "$PLIST"');
    expect(workflow.match(/report\/device-family\.txt/g)?.length).toBeGreaterThanOrEqual(3);
    expect(read(".github", "workflows", "ios-simulator-screenshots.yml")).toContain("Print CFBundleExecutable");
  });
});
