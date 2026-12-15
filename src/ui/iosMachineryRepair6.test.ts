import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { screenProblems } from "../../scripts/screenshot-gate";
import { scopeSigning } from "../../scripts/ios-signing-scope";

// Explicit generous timeout, never the default: these executed machinery tests are the
// production gate, and a busy runner must not fail a correct build on wall clock. Spawned
// stubs carry 60 second bounds of their own, so a hung stub still fails.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR6 ADVERSARIAL CASES. Setting shaped lines inside multiline
// comments through the signing parser, quoted and apostrophe stub corners and the nm
// private external line through the symbol CLI, currency balance through the screenshot
// rules, and an empty nested app folder through the bundle CLI. Synthetic fixtures only.
// Nothing here builds, signs, dispatches, or proves a runner, a real IPA, a real SDK, a
// real dump, OCR, or a looked at picture.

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

function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair6-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const plist =
  '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>' +
  "<key>CFBundleExecutable</key><string>LabelLeaf</string>" +
  "<key>CFBundleIdentifier</key><string>com.gatheringmoss.labelleaf</string>" +
  "<key>UIDeviceFamily</key><array><integer>1</integer></array></dict></plist>\n";
const GOOD: Record<string, number | string> = {
  "Payload/LabelLeaf.app/main.jsbundle": 100_000,
  "Payload/LabelLeaf.app/Info.plist": plist,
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
const SYS = "         (undefined) external _system_thing (from libSystem)\n";
const V4_GOOD =
  "--- !tapi-tbd\ntbd-version: 4\ntargets: [ armv7-ios, arm64-ios, arm64e-ios ]\n" +
  "install-name: '/usr/lib/libSystem.B.dylib'\nexports: # the section, with a trailing comment\n" +
  "  - targets: [ armv7-ios, arm64-ios, arm64e-ios ]\n    symbols: [ _system_thing ]\n" +
  "    weak-objc-classes: [ WeakThing ]\n";

// nm and file stubs keyed by the path inside the app, so two binaries sharing a basename are
// two binaries in the fixture, exactly the ambiguity under test.
function runSymbols(
  dir: string,
  entries: Record<string, number | string>,
  nm: Record<string, { defined: string; undefined: string }>,
  sdkBody = V4_GOOD,
) {
  const nmDir = join(dir, "nm");
  const bin = join(dir, "bin");
  mkdirSync(nmDir, { recursive: true });
  mkdirSync(bin, { recursive: true });
  for (const [name, body] of Object.entries(nm)) {
    const key = name.split("/").join("__");
    writeFileSync(join(nmDir, `${key}.defined`), body.defined);
    writeFileSync(join(nmDir, `${key}.undefined`), body.undefined);
  }
  const keyOf = 'for last in "$@"; do :; done\nkey=$(printf %s "$last" | sed "s|.*/LabelLeaf.app/||; s|/|__|g")\n';
  writeFileSync(join(bin, "file"), `#!/usr/bin/env bash\n${keyOf}if [ -f "$NM_DIR/$key.defined" ]; then echo "Mach-O 64-bit arm64"; else echo data; fi\n`, { mode: 0o755 });
  writeFileSync(
    join(bin, "nm"),
    `#!/usr/bin/env bash\n${keyOf}case "$*" in *"-g -U"*) cat "$NM_DIR/$key.defined" ;; *) cat "$NM_DIR/$key.undefined" ;; esac\n`,
    { mode: 0o755 },
  );
  const sdk = join(dir, "sdk");
  mkdirSync(sdk, { recursive: true });
  writeFileSync(join(sdk, "libSystem.tbd"), sdkBody);
  if (sdkBody) writeFileSync(join(sdk, "Sentinels.tbd"), SENTINEL_STUB);
  const report = join(dir, "symbol-check.txt");
  const r = spawnSync("python3", [join(ROOT, "scripts", "check_ipa_symbols.py"), makeIpa(dir, entries), "--sdk", sdk, "--report", report], {
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, NM_DIR: nmDir, PATH: `${bin}:${process.env.PATH ?? ""}` },
  });
  return { status: r.status, text: `${r.stdout ?? ""}${r.stderr ?? ""}`, report };
}
const one = (undefined: string, def = defined("_main")) => ({ LabelLeaf: { defined: def, undefined } });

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
// A simulator condition: the comment visibility point stands, and the one generated
// sdk=iphoneos* identity repair10 removes is never the refused marker here.
const CONDITIONAL = '"CODE_SIGN_IDENTITY[sdk=iphonesimulator*]" = "Apple Development";';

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

const commented = (...lines: string[]) => `/*\n${lines.map((l) => `\t\t\t\t${l}`).join("\n")}\n\t\t\t\t*/`;
const codeOnly = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("signing settings stand in code, never in a comment", () => {
  it("a bundle identifier only inside a multiline comment identifies nothing", () => {
    const debug = { ...DEBUG, bundle: undefined, extra: commented(`PRODUCT_BUNDLE_IDENTIFIER = ${APP};`) };
    expect(() => scopeSigning(project([debug, RELEASE, PKG]), OPTS)).toThrow(/not exactly one Debug and one Release/);
    const neither = [DEBUG, RELEASE].map((c) => ({ ...c, bundle: undefined, extra: commented(`PRODUCT_BUNDLE_IDENTIFIER = ${APP};`) }));
    expect(() => scopeSigning(project([...neither, PKG]), OPTS)).toThrow(/no build configuration carries/);
  });

  it("a commented conditional, duplicate, switch, legacy, or name false fails nothing", () => {
    const debug = {
      ...DEBUG,
      extra: commented(
        CONDITIONAL,
        "CODE_SIGN_STYLE = Automatic;",
        "CODE_SIGNING_ALLOWED = NO;",
        "CODE_SIGNING_REQUIRED = NO;",
        "PROVISIONING_PROFILE = old;",
        "PROVISIONING_PROFILE = older;",
        "name = Release;",
        "baseConfigurationReference = CCCCCCCCCCCCCCCCCCCC0001;",
      ),
    };
    const r = scopeSigning(project([debug, RELEASE, PKG]), OPTS);
    expect(r.signed.length).toBe(2);
    expect(r.legacyCleared).toBe(0);
    expect(r.baseConfigurationReferences).toBe(0);
    // The same lines in code still refuse, so the comment is the only difference.
    expect(() => scopeSigning(project([{ ...DEBUG, extra: CONDITIONAL }, RELEASE, PKG]), OPTS)).toThrow(/conditional/);
    expect(() => scopeSigning(project([{ ...DEBUG, extra: "CODE_SIGN_STYLE = Automatic;" }, RELEASE, PKG]), OPTS)).toThrow(/more than once/);
    expect(() => scopeSigning(project([{ ...DEBUG, extra: "CODE_SIGNING_ALLOWED = NO;" }, RELEASE, PKG]), OPTS)).toThrow(/fight the manual signing/);
  });

  it("all four keys only in a comment are inserted in code, outside any comment", () => {
    const only = commented(
      "CODE_SIGN_STYLE = Automatic;",
      'CODE_SIGN_IDENTITY = "Apple Development";',
      "DEVELOPMENT_TEAM = OLDTEAM123;",
      'PROVISIONING_PROFILE_SPECIFIER = "Old Profile";',
    );
    const text = project([{ ...DEBUG, extra: only }, { ...RELEASE, extra: only }, PKG]).replaceAll(
      "\t\t\t\tCODE_SIGN_STYLE = Automatic;\n",
      "",
    );
    const r = scopeSigning(text, OPTS);
    expect(r.signed.length).toBe(2);
    const code = codeOnly(r.text);
    for (const line of [
      "CODE_SIGN_STYLE = Manual;",
      'CODE_SIGN_IDENTITY = "Apple Distribution";',
      "DEVELOPMENT_TEAM = TEAM123456;",
      'PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store";',
    ]) {
      expect(code.split(line).length - 1, line).toBe(2);
    }
    expect(code).not.toContain("OLDTEAM123");
    expect(code).not.toContain("Old Profile");
  });

  it("structure inside a comment closes nothing, and a non app comment is left alone", () => {
    const debug = { ...DEBUG, extra: `/*\n\t\t};\n\t\t\t};\n\t\tCCCCCCCCCCCCCCCCCCCC0001 = {\n\t\t\t\t*/` };
    const pkg = { ...PKG, extra: commented("DEVELOPMENT_TEAM = OLDTEAM123;", CONDITIONAL) };
    const r = scopeSigning(project([debug, RELEASE, pkg]), OPTS);
    expect(r.signed.length).toBe(2);
    expect(codeOnly(r.text)).not.toContain("OLDTEAM123");
    expect(r.text).toContain("OLDTEAM123");
    // Code after a comment, and a comment between a key and its equals, are still code.
    expect(() => scopeSigning(project([{ ...DEBUG, extra: `/* note */ ${CONDITIONAL}` }, RELEASE, PKG]), OPTS)).toThrow(/conditional|cannot parse/);
    expect(() => scopeSigning(project([{ ...DEBUG, extra: "CODE_SIGNING_ALLOWED /* note */ = NO;" }, RELEASE, PKG]), OPTS)).toThrow(/fight the manual signing/);
    const escaped = { ...PKG, extra: commented('"CODE_SIGN_\\U0049DENTITY[sdk=iphoneos*]" = "Apple Development";') };
    expect(scopeSigning(project([DEBUG, RELEASE, escaped]), OPTS).signed.length).toBe(2);
  });
});

describe("stub lists are read at the block indentation, and a hidden nm symbol defines nothing", () => {
  const good = "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n";
  it("executed: a quoted string, an unread list, and a comment after an apostrophe export nothing", () => {
    const cases: Record<string, string> = {
      quotedLibraries:
        good + 'reexports:\n  - targets: [ arm64-ios ]\n    libraries: [ "symbols: [ _system_thing ]" ]\n',
      singleQuoted:
        good + "reexports:\n  - targets: [ arm64-ios ]\n    libraries: [ 'symbols: [ _system_thing ]' ]\n",
      unreadList: good.replace("symbols: [ _other_thing ]", "allowable-clients: [ symbols: [ _system_thing ] ]\n    symbols: [ _other_thing ]"),
      nestedKnown: "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ [ _system_thing ] ]\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n",
      apostrophe: good + "    note: don't stop here # symbols: [ _system_thing ]\n",
      quotedTargets: "exports:\n  - libraries: [ \"targets: [ arm64-ios ]\" ]\n    symbols: [ _system_thing ]\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n",
      apostropheOnly: "exports:\n  - targets: [ arm64-ios ]\n    note: don't # symbols: [ _system_thing ]\n    symbols: [ _other_thing ]\n",
    };
    for (const [name, sdk] of Object.entries(cases)) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(SYS), sdk);
        expect(r.status, `${name}: ${r.text}`).toBe(1);
        expect(r.text, name).not.toContain("RESULT: CLEAR");
      });
    }
  });

  it("executed: quoted entries and a real list beside a libraries list still pass", () => {
    inTemp((dir) => {
      const sdk =
        "tbd-version: 4\ninstall-name: '/usr/lib/lib#System.dylib'\nexports:\n" +
        "  - targets: [ 'arm64-ios' ]\n    libraries: [ \"symbols: [ _fake ]\" ]\n" +
        "    symbols: [ \"_system_thing\", '_second' ]\n";
      const r = runSymbols(dir, GOOD, one(`${SYS}         (undefined) external _second (from libSystem)\n`), sdk);
      expect(r.status, r.text).toBe(0);
    });
  });

  it("executed: non-external (was a private external) parses and defines no external", () => {
    const hidden = "0000000100001000 (__TEXT,__text) non-external (was a private external) _hidden_thing\n";
    inTemp((dir) => {
      expect(runSymbols(dir, GOOD, one(SYS, defined("_main") + hidden)).status).toBe(0);
    });
    inTemp((dir) => {
      const r = runSymbols(dir, GOOD, one("         (undefined) external _hidden_thing\n", defined("_main") + hidden));
      expect(r.status, r.text).toBe(1);
      expect(r.text).toContain("_hidden_thing");
    });
    inTemp((dir) => {
      const bad = "0000000100001000 (__TEXT,__text) external (was a private external) _hidden_thing\n";
      const r = runSymbols(dir, GOOD, one(SYS, defined("_main") + bad));
      expect(r.status, r.text).toBe(1);
      expect(existsSync(r.report)).toBe(true);
    });
  });
});

describe("currency balance and the built app folder", () => {
  // Repair8: control and period paired, so a yearly line stands beside Choose Yearly.
  const plan = (line: string) =>
    dumpOf([...TOP, el(line, 300), el(line.includes("a year") ? "Choose Yearly" : "Choose Monthly", 360)]);

  it("the named local markers, lakh grouping, and decimal word codes pass", () => {
    // Synthetic fixture shapes only: no app price, store answer, or locale is claimed.
    for (const line of [
      "Mex$99 a month", "Mex$ 99.00 a month", "₹1,00,000 a year", "₹12,34,567 a year",
      "899 руб. a month", "29 kr. a month", "29,00 kr. a month", "E£99.99 a month",
      "SR 29.99 a month", "29.99 د.إ. a month", "د.إ. 29.99 a month", "29.99 ر.س. a month",
      "TRY 99,99 a month", "99,99 PEN a month", "R 99,99 a month", "$0.99 a month",
      "CHF 9 a month", "T$ 19.99 a month",
    ]) {
      expect(screenProblems("03-paywall-top", plan(line)), line).toEqual([]);
    }
  });

  it("a word code or bare R against a bare integer, and zero in any spelling, are no price", () => {
    for (const line of [
      "9 ALL a month", "TRY 9 a month", "TOP 9 a month", "9 PEN a month", "9 CUP a month",
      "MAD 9 a month", "R 9 a month", "9 R a month", "$0 a month", "$0.00 a month",
      "0,00 € a month", "CHF 0.00 a month", "Rp 0 a month", "$00.00 a month", "1,00,000 a year", "Mex 99 a month",
    ]) {
      expect(screenProblems("03-paywall-top", plan(line)).length, line).toBeGreaterThan(0);
    }
    // The alert rule, exact: the app calls the system alert in queue and recovery paths,
    // and none of the five captured states should trigger one.
    const alert = { AXLabel: "Something", role: "alert", frame: { x: 16, y: 2000, width: 200, height: 40 } };
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, DOWN, alert])).length).toBeGreaterThan(0);
  });

  it("executed: an empty nested Other.app folder fails the built app CLI; an appex passes", () => {
    const built = (dir: string, nested?: string) => {
      const app = join(dir, "LabelLeaf.app");
      mkdirSync(app, { recursive: true });
      writeFileSync(join(app, "main.jsbundle"), Buffer.alloc(100_000, 65));
      writeFileSync(join(app, "Info.plist"), plist);
      writeFileSync(join(app, "LabelLeaf"), "synthetic executable\n");
      if (nested) mkdirSync(join(app, nested), { recursive: true });
      const r = spawnSync(join(ROOT, "node_modules", ".bin", "tsx"), [join(ROOT, "scripts", "ipa-bundle-gate.ts"), app], {
        encoding: "utf8",
        timeout: 60_000,
      });
      return { status: r.status, text: `${r.stdout ?? ""}${r.stderr ?? ""}` };
    };
    inTemp((dir) => expect(built(dir).status).toBe(0));
    inTemp((dir) => {
      const r = built(dir, "PlugIns/Other.app");
      expect(r.status, r.text).toBe(1);
      expect(r.text).toContain("nested app");
    });
    inTemp((dir) => {
      const r = built(dir, "Other.APP");
      expect(r.status, r.text).toBe(1);
    });
    inTemp((dir) => expect(built(dir, "PlugIns/Share.appex").status).toBe(0));
  });
});
