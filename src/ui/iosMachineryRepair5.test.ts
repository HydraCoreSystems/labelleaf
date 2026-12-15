import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { screenProblems } from "../../scripts/screenshot-gate";
import { judgeBundles } from "../../scripts/ipa-bundle-gate";
import { scopeSigning } from "../../scripts/ios-signing-scope";

// Explicit generous timeout, never the default: these executed machinery tests are the
// production gate, and a busy runner must not fail a correct build on wall clock. Spawned
// stubs carry 60 second bounds of their own, so a hung stub still fails.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR5 ADVERSARIAL CASES. Version 4 SDK stubs in the targets spelling a
// current SDK ships, ambiguous short library names, and the ordinary nm header line through
// the symbol CLI on real IPA shaped zips; comments and escaped spellings through the signing
// parser; currency markers, stacked frames, and the disabled opacity through the screenshot
// rules. Synthetic fixtures only. Nothing here builds, signs, dispatches, or proves a runner,
// a real IPA, a real SDK, a real dump, OCR, or a looked at picture.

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
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair5-"));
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

describe("the symbol CLI reads current SDK stubs and refuses what it cannot place", () => {
  it("executed: a version 4 targets stub, weak classes, a trailing comment, and the nm header pass", () => {
    inTemp((dir) => {
      const r = runSymbols(dir, GOOD, one(
        SYS +
          "         (undefined) external _OBJC_CLASS_$_WeakThing (from Foundation)\n" +
          "         (undefined) [referenced dynamically] external _system_thing (from libSystem)\n",
        "0000000100000000 (__TEXT,__text) [referenced dynamically] external __mh_execute_header\n" +
          "0000000100001000 (__TEXT,__text) [no dead strip] external _main\n",
      ));
      expect(r.status, r.text).toBe(0);
    });
  });

  it("executed: no non arm64, unplaced, bare, or comment list clears an arm64 reference", () => {
    const good = "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n";
    const cases: Record<string, string> = {
      simulator: "tbd-version: 4\nexports:\n  - targets: [ x86_64-ios-simulator ]\n    symbols: [ _system_thing ]\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n",
      arm64e: `${good}  - targets: [ arm64e-ios ]\n    symbols: [ _system_thing ]\n`,
      armv7: `${good}  - targets: [ armv7-ios, armv7s-ios ]\n    symbols: [ _system_thing ]\n`,
      arm64sim: `${good}  - targets: [ arm64-ios-simulator ]\n    symbols: [ _system_thing ]\n`,
      macos: `${good}  - targets: [ arm64-macos ]\n    symbols: [ _system_thing ]\n`,
      secondBlock: `${good}  - targets: [ x86_64-ios-simulator ]\n    symbols: [ _system_thing ]\n`,
      unplaced: `${good}  - symbols: [ _system_thing ]\n`,
      bare: `symbols: [ _system_thing ]\n${good}`,
      comment: `${good}    # symbols: [ _system_thing ]\n`,
      fileLevelOnly: "tbd-version: 4\ntargets: [ arm64-ios ]\nexports:\n  - symbols: [ _system_thing ]\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n",
      bothMustHold: `${good}  - targets: [ arm64-ios ]\n    archs: [ x86_64 ]\n    symbols: [ _system_thing ]\n`,
      oldArchs: "exports:\n  - archs: [ arm64 ]\n    symbols: [ _other_thing ]\n  - archs: [ x86_64 ]\n    symbols: [ _system_thing ]\n",
      undefineds: `${good}undefineds:\n  - targets: [ arm64-ios ]\n    symbols: [ _system_thing ]\n`,
    };
    for (const [name, sdk] of Object.entries(cases)) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(SYS), sdk);
        expect(r.status, `${name}: ${r.text}`).toBe(1);
        expect(r.text, name).not.toContain("RESULT: CLEAR");
      });
    }
  });

  it("executed: the older archs spelling and a placed reexports list still pass", () => {
    inTemp((dir) => {
      const sdk =
        "archs: [ arm64, arm64e ]\nplatform: ios\nexports:\n  - archs: [ arm64 ]\n    symbols: [ _system_thing ]\n" +
        "reexports:\n  - archs: [ arm64 ]\n    libraries: [ '/usr/lib/libOther.tbd' ]\n    symbols: [ _reexported_thing ]\n";
      const r = runSymbols(dir, GOOD, one(`${SYS}         (undefined) external _reexported_thing (from libSystem)\n`), sdk);
      expect(r.status, r.text).toBe(0);
    });
  });

  it("executed: a JSON or version 5 stub fails plainly by name, with a report", () => {
    for (const sdk of ['{ "tbd-version": 5, "exports": [] }\n', "tbd-version: 5\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ _system_thing ]\n"]) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(SYS), sdk);
        expect(r.status, r.text).toBe(1);
        expect(r.text).toContain("a shape this parser does not read");
        expect(existsSync(r.report)).toBe(true);
        expect(readFileSync(r.report, "utf8")).toContain("FAIL CLOSED");
      });
    }
  });

  it("executed: an ambiguous short library name refuses with both paths, never merges", () => {
    inTemp((dir) => {
      const entries = { ...GOOD, "Payload/LabelLeaf.app/Frameworks/A.framework/Same": "x\n", "Payload/LabelLeaf.app/Frameworks/B.framework/Same": "x\n" };
      const r = runSymbols(dir, entries, {
        LabelLeaf: { defined: defined("_main"), undefined: "         (undefined) external _second (from Same)\n" },
        "Frameworks/A.framework/Same": { defined: defined("_first"), undefined: SYS },
        "Frameworks/B.framework/Same": { defined: defined("_second"), undefined: SYS },
      });
      expect(r.status, r.text).toBe(1);
      expect(r.text).toContain("ambiguous");
      expect(r.text).toContain("A.framework/Same");
      expect(r.text).toContain("B.framework/Same");
    });
    inTemp((dir) => {
      const entries = { ...GOOD, "Payload/LabelLeaf.app/Frameworks/Foo.framework/Foo": "x\n", "Payload/LabelLeaf.app/Frameworks/Foo.dylib": "x\n" };
      const r = runSymbols(dir, entries, {
        LabelLeaf: { defined: defined("_main"), undefined: "         (undefined) external _dylibOnly (from Foo)\n" },
        "Frameworks/Foo.framework/Foo": { defined: defined("_frameworkOnly"), undefined: SYS },
        "Frameworks/Foo.dylib": { defined: defined("_dylibOnly"), undefined: SYS },
      });
      expect(r.status, r.text).toBe(1);
      expect(r.text).toContain("ambiguous");
    });
  });

  it("executed: a versioned dylib answers to its plain name, and a resource .app file is no app", () => {
    inTemp((dir) => {
      const entries = {
        ...GOOD,
        "Payload/LabelLeaf.app/Frameworks/libFoo.1.dylib": "x\n",
        "Payload/LabelLeaf.app/notes.app": "a resource file, not a bundle\n",
      };
      const r = runSymbols(dir, entries, {
        LabelLeaf: { defined: defined("_main"), undefined: "         (undefined) external _fooFunc (from libFoo)\n" },
        "Frameworks/libFoo.1.dylib": { defined: defined("_fooFunc"), undefined: SYS },
      });
      expect(r.status, r.text).toBe(0);
    });
    const entries = Object.entries(GOOD).map(([name, body]) => ({ name, size: typeof body === "number" ? body : body.length }));
    expect(judgeBundles([...entries, { name: "Payload/LabelLeaf.app/notes.app", size: 5 }], 100_000, { kind: "ipa" }).problems).toEqual([]);
    expect(judgeBundles([...entries, { name: "Payload/LabelLeaf.app/PlugIns/Other.app/Info.plist", size: 5 }], 100_000, { kind: "ipa" }).problems.length).toBeGreaterThan(0);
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
// The generated form itself, used here only inside a comment and in blocks whose escaped isa
// spelling refuses whole, never as an eligible direct line.
const CONDITIONAL = '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Development";';

describe("signing comments are comments and escaped code is seen", () => {
  it("comments naming the class or a guarded key, in any place, do not refuse a correct project", () => {
    const noted = { ...PKG, extra: "/* CODE_SIGN_IDENTITY and XCBuildConfiguration live elsewhere */" };
    expect(scopeSigning(project([DEBUG, RELEASE, noted]), OPTS).signed.length).toBe(2);
    expect(scopeSigning(`${project()}// XCBuildConfiguration note\n/* a note\n   XCBuildConfiguration over two lines */\n`, OPTS).signed.length).toBe(2);
    // A whole fake block inside a block comment is a comment, not a configuration.
    // Comments do not nest, so the fixture carries no inner comment marker.
    const fake = `/* CCCCCCCCCCCCCCCCCCCC0001 = {\n isa = XCBuildConfiguration;\n ${CONDITIONAL}\n }; */\n`;
    expect(scopeSigning(project() + fake, OPTS).signed.length).toBe(2);
  });

  it("an escaped isa or key spelling refuses, inside the section and outside it", () => {
    const escapedIsa = "isa = XCBuild\\U0043onfiguration;";
    expect(() => scopeSigning(`${project()}${block({ ...PKG, id: "CCCCCCCCCCCCCCCCCCCC0001", isa: escapedIsa, extra: CONDITIONAL })}\n`, OPTS)).toThrow(/outside the one/);
    expect(() => scopeSigning(project([DEBUG, RELEASE, { ...PKG, isa: escapedIsa, extra: CONDITIONAL }]), OPTS)).toThrow(/refusing to edit/);
    const escapedKey = { ...PKG, extra: '"CODE_SIGN_\\U0049DENTITY[sdk=iphoneos*]" = "Apple Development";' };
    expect(() => scopeSigning(project([DEBUG, RELEASE, escapedKey]), OPTS)).toThrow(/cannot parse/);
  });

  it("a compact or non 24 hex configuration still refuses", () => {
    const compact = project().replace(
      "/* End XCBuildConfiguration section */",
      '\t\tDDDDDDDDDDDDDDDDDDDD0001 /* Release */ = {isa = XCBuildConfiguration; buildSettings = {}; name = Release; };\n/* End XCBuildConfiguration section */',
    );
    expect(() => scopeSigning(compact, OPTS)).toThrow(/refusing to edit/);
    expect(() => scopeSigning(project([DEBUG, RELEASE, { ...PKG, id: "BBBB0002" }]), OPTS)).toThrow(/refusing to edit/);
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

describe("screenshot currency, stacked frames, and the disabled opacity", () => {
  // Repair8: control and period paired, so a yearly line stands beside Choose Yearly.
  const plan = (line: string, choose?: Extra) =>
    dumpOf([...TOP, el(line, 300), choose ?? el(line.includes("a year") ? "Choose Yearly" : "Choose Monthly", 360)]);

  it("the letter markers real storefronts print pass, on either side of the amount", () => {
    // Synthetic fixture shapes only: no app price, store answer, or locale is claimed.
    for (const line of [
      "Rp 29.000 a month", "RM 14.90 a month", "S/. 14.90 a month", "S/ 14.90 a month",
      "kr 29,00 a month", "29,00 kr a month", "Kč 99 a month", "99 Kč a month",
      "R$ 14,90 a month", "CHF 9 a month", "9,99 € a month", "$9.99 a month",
      "₹ 299 a month", "₩12,000 a month", "29,99 zł a month", "1 299 Ft a month",
      "Rs 299 a month", "R 99,99 a month", "HK$ 78 a month", "14,90 lei a month",
      "US$9.99 a year", "₺99,99 a month", "299 ₫ a month", "9.99 USD a month",
    ]) {
      expect(screenProblems("03-paywall-top", plan(line)), line).toEqual([]);
    }
  });

  it("a word that is no currency, and a digit with no marker, are no price", () => {
    for (const line of [
      "9 THE a month", "ABC 9 a month", "XXX 9 a month", "9 abc a month", "X 9 a month",
      "US 9 a month", "9 a month", "24 hours before a month ends", "3 features refreshed a month",
      "9.9999 CHF a month", "store price a month",
    ]) {
      expect(screenProblems("03-paywall-top", plan(line)).length, line).toBeGreaterThan(0);
    }
  });

  it("distinct words stacked a point apart are one place, not a screen; a slight touch passes", () => {
    const stacked = dumpOf([el("LabelLeaf Unlimited", 200), el("Every feature works the same", 201), el("The store could not be reached", 400)]);
    expect(screenProblems("03-paywall-top", stacked).length).toBeGreaterThan(0);
    const half = dumpOf([el("LabelLeaf Unlimited", 200), el("Every feature works the same", 214), el("The store could not be reached", 400)]);
    expect(screenProblems("03-paywall-top", half).length).toBeGreaterThan(0);
    const touching = dumpOf([el("LabelLeaf Unlimited", 200), el("Every feature works the same", 226), el("The store could not be reached", 400)]);
    expect(screenProblems("03-paywall-top", touching)).toEqual([]);
  });

  it("this app's disabled opacity is on the screen; anything dimmer satisfies nothing", () => {
    expect(screenProblems("03-paywall-top", plan("CHF 9 a month", el("Choose Monthly", 360, { opacity: 0.45 })))).toEqual([]);
    for (const opacity of [0.43, 0.01, 0, 1.1]) {
      expect(screenProblems("03-paywall-top", plan("CHF 9 a month", el("Choose Monthly", 360, { opacity }))).length, String(opacity)).toBeGreaterThan(0);
    }
    // The ordered strictness stays: a non hidden alert fails whatever its frame. This app
    // does call the system alert in its queue and recovery paths, and none of the five
    // captured states should trigger one, so a real dump carrying one stops loudly.
    const alert = { AXLabel: "Something", role: "alert", frame: { x: 16, y: 2000, width: 200, height: 40 } };
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, DOWN, alert])).length).toBeGreaterThan(0);
  });
});
