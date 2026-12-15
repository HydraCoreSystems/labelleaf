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

// APPLE MACHINERY, REPAIR9 ADVERSARIAL CASES. Unrecognized stub key spellings through the
// symbol CLI, bracket condition spacing through the signing parser, and every dash or minus
// price shape through the screenshot rules. Synthetic fixtures only. Nothing here builds,
// signs, dispatches, or proves a runner, a real IPA, a real SDK, a real dump, or OCR.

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
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair9-"));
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
const D = "AAAAAAAAAAAAAAAAAAAA0001";
const R = "AAAAAAAAAAAAAAAAAAAA0002";
const P = "BBBBBBBBBBBBBBBBBBBB0002";
const cfg = (id: string, name: string, body: string) =>
  `\n\t\t${id} /* ${name} */ = {\n\t\t\tisa = XCBuildConfiguration;\n${body}\n\t\t};`;
const at = (depth: number, lines: string[]) => lines.map((l) => "\t".repeat(depth) + l).join("\n");
interface Std {
  inside?: string[];
  before?: string[];
  after?: string[];
  bundle?: string;
  open?: string;
}
const std = (id: string, name: string, o: Std = {}) =>
  cfg(
    id,
    name,
    [
      ...(o.before?.length ? [at(3, o.before)] : []),
      o.open ?? "\t\t\tbuildSettings = {",
      at(4, o.inside ?? ["CODE_SIGN_STYLE = Automatic;", `PRODUCT_BUNDLE_IDENTIFIER = "${o.bundle ?? APP}";`]),
      "\t\t\t};",
      ...(o.after?.length ? [at(3, o.after)] : []),
      `\t\t\tname = ${name};`,
    ].join("\n"),
  );
const project = (blocks: string[] = [std(D, "Debug"), std(R, "Release"), std(P, "Release", { bundle: "org.cocoapods.ExpoIap" })]) =>
  `{\n\tobjects = {\n/* Begin XCBuildConfiguration section */${blocks.join("")}\n/* End XCBuildConfiguration section */\n\t};\n}\n`;
const pkg = () => std(P, "Release", { bundle: "org.cocoapods.ExpoIap" });
const KEYS = [
  "CODE_SIGN_STYLE = Automatic;",
  'CODE_SIGN_IDENTITY = "Apple Development";',
  "DEVELOPMENT_TEAM = OLDTEAM123;",
  'PROVISIONING_PROFILE_SPECIFIER = "Old Profile";',
];
/** The dictionary text and the text outside it, for one edited configuration. */
function parts(text: string, id: string): { inside: string; outside: string } {
  const start = text.indexOf(`${id} /*`);
  const block = text.slice(start, text.indexOf("\n\t\t};", start));
  const open = block.indexOf("buildSettings = {");
  const close = block.indexOf("\n\t\t\t};", open);
  return { inside: block.slice(open, close), outside: block.slice(0, open) + block.slice(close) };
}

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



describe("an unrecognized stub key spelling never inherits exports", () => {
  const head4 =
    "--- !tapi-tbd\ntbd-version: 4\ntargets: [ armv7-ios, arm64-ios, arm64e-ios ]\n" +
    "install-name: '/usr/lib/libSystem.B.dylib'\ncurrent-version: 1351\n";
  const arm64 = "  - targets: [ arm64-ios ]\n    symbols: [ _system_thing ]\n";
  const decoy = "  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n";
  const run = (sdk: string) => inTemp((dir) => runSymbols(dir, GOOD, one(SYS), sdk));

  it("executed: bare forms, document ends, umbrellas, and ordinary keys still clear", () => {
    const doc = (sym: string) =>
      `--- !tapi-tbd\ntbd-version: 4\ninstall-name: '/usr/lib/lib${sym}.dylib'\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ ${sym} ]\n...\n`;
    for (const [name, sdk] of Object.entries({
      bareUndefineds: head4 + "exports:\n" + arm64 + "undefineds:\n" + decoy + "...\n",
      exportsLast: head4 + "exports:\n" + decoy.replace("_other", "_armv7") + arm64 + "...\n",
      umbrella: doc("_other_thing") + doc("_system_thing"),
      underscoreTop: head4 + "some_top_key: 1\n_other: x\nexports:\n" + arm64 + "...\n",
      uuidsAndFlags: head4 + "flags: [ not_app_extension_safe ]\nuuids:\n  - targets: [ arm64-ios ]\n    value: 00000000-0000-0000-0000-000000000000\nexports:\n" + arm64 + "...\n",
      dashAtStart: "--- !tapi-tbd\ntbd-version: 4\nexports:\n- targets: [ arm64-ios ]\n  symbols: [ _system_thing ]\n...\n",
      nonExportDashAtStart: head4 + "uuids:\n- targets: [ arm64-ios ]\nexports:\n" + arm64 + "...\n",
      wrappedIndented: head4 + "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _system_thing,\n               '_second' ]\n    note: |\n      ...\n      \"undefineds\":\n...\n",
      nestedUnknown: head4 + "exports:\n  - targets: [ arm64-ios ]\n    metadata:\n      undefineds: [ _fake ]\n    symbols: [ _system_thing ]\n...\n",
      older: "--- !tapi-tbd-v2\narchs: [ arm64 ]\nexports:\n  - archs: [ arm64 ]\n    symbols: [ _system_thing ]\n...\n",
      version4Spaces: "--- !tapi-tbd\ntbd-version:   4\nexports:\n" + arm64 + "...\n",
    })) {
      const r = run(sdk);
      expect(r.status, `${name}: ${r.text}`).toBe(0);
    }
  });

  it("executed: quoted, spaced, complex, indented, and tight undefineds or exports refuse", () => {
    // In every case the needed symbol stands only under the unrecognized spelling, or a
    // second section, so a clear result would be the false clear under test.
    const after = (line: string) => head4 + "exports:\n" + decoy + line + arm64 + "...\n";
    const cases: Record<string, string> = {
      doubleQuoted: after('"undefineds":\n'),
      singleQuoted: after("'undefineds':\n"),
      spacedColon: after("undefineds :\n"),
      complex: after("? undefineds\n:\n"),
      complexQuoted: after('? "undefineds"\n:\n'),
      anchored: after("&a undefineds:\n"),
      tagged: after("!!str undefineds:\n"),
      escapedKey: after('"\\u0075ndefineds":\n'),
      tightValue: after("undefineds:[]\n"),
      quotedSecondExports: after('"exports":\n'),
      spacedSecondExports: after("exports :\n"),
      singleSecondExports: after("'exports':\n"),
      complexSecondExports: after("? exports\n:\n"),
      reexportsQuoted: after('"reexports":\n'),
      indented1: after(" undefineds:\n"),
      indented2: after("  undefineds:\n"),
      indented3: after("   undefineds:\n"),
      indentedQuotedKey: after('    "undefineds":\n'),
      deeperThanClosed: after("      undefineds:\n"),
      tabbed: after("\tundefineds:\n"),
      beforeFirstBlock: head4 + "exports:\n  undefineds:\n" + arm64 + "...\n",
      quotedAlone: head4 + '"exports":\n' + arm64 + "...\n",
      scalarTop: head4 + "exports:\n" + decoy + "stray\n" + arm64,
      flowContinuationAtStart: head4 + "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing,\n_system_thing ]\n...\n",
      strayThenGood: head4 + "exports:\n" + decoy + "    stray junk\n" + arm64 + "...\n",
      flowBlockThenGood: head4 + "exports:\n  - { targets: [ arm64-ios ] }\n" + arm64 + "...\n",
      unclosedThenGood: head4 + "exports:\n  - targets: [ arm64-ios ]\n    note: [ unclosed\n" + arm64 + "...\n",
      duplicateThenStray: head4 + "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _a ]\n    symbols: [ _b ]\n    stray junk\n" + arm64 + "...\n",
      duplicateUnderscore: head4 + "some_top_key: 1\nsome_top_key: 2\nexports:\n" + arm64 + "...\n",
      duplicateLeadingUnderscore: head4 + "_top: 1\n_top: 2\nexports:\n" + arm64 + "...\n",
      shallowerDash: head4 + "exports:\n" + decoy + "- targets: [ arm64-ios ]\n  symbols: [ _system_thing ]\n",
      quotedInstall: '--- !tapi-tbd\ntbd-version: 4\n"install-name": x\nexports:\n' + arm64,
      secondDocumentQuoted: head4 + "exports:\n" + decoy + "...\n--- !tapi-tbd\ntbd-version: 4\nexports:\n" + decoy + '"undefineds":\n' + arm64 + "...\n",
    };
    for (const [name, sdk] of Object.entries(cases)) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(SYS), sdk);
        expect(r.status, `${name}: ${r.text}`).toBe(1);
        expect(r.text, name).not.toContain("RESULT: CLEAR");
        expect(existsSync(r.report), name).toBe(true);
      });
    }
  });

  it("executed: tbd-version in any spelling but the one read refuses by name", () => {
    const v = (line: string) => `--- !tapi-tbd\n${line}\nexports:\n` + arm64 + "...\n";
    for (const [name, sdk] of Object.entries({
      bare5: v("tbd-version: 5"), bare10: v("tbd-version: 10"),
      quotedValue: v("tbd-version: '5'"), doubleQuotedValue: v('tbd-version: "5"'),
      quoted4: v("tbd-version: '4'"), spacedColon: v("tbd-version : 5"),
      quotedKey: v('"tbd-version": 5'), singleKey: v("'tbd-version': 5"),
      complex: v("? tbd-version\n: 5"), tight: v("tbd-version:5"),
      decimal: v("tbd-version: 5.0"), signed: v("tbd-version: +5"),
      anchored: v("tbd-version: &a 5"), tagged: v("tbd-version: !!int 5"),
      trailing: v("tbd-version: 5 junk"), empty: v("tbd-version:"),
      secondDocument: head4 + "exports:\n" + arm64 + "...\n--- !tapi-tbd\ntbd-version: '5'\nexports:\n" + decoy + "...\n",
    })) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(SYS), sdk);
        expect(r.status, `${name}: ${r.text}`).toBe(1);
        expect(existsSync(r.report), name).toBe(true);
      });
    }
  });
});

describe("bracket condition spacing and exotic minus price shapes", () => {
  it("refuses the same conditional key in any spacing or condition order", () => {
    for (const pair of [
      ['"EXCLUDED_ARCHS[sdk=iphoneos*]" = arm64;', '"EXCLUDED_ARCHS[sdk = iphoneos*]" = x86_64;'],
      ['"EXCLUDED_ARCHS[sdk=iphoneos*]" = arm64;', '"EXCLUDED_ARCHS[ sdk=iphoneos* ]" = x86_64;'],
      ['"EXCLUDED_ARCHS[sdk=iphoneos*]" = arm64;', '"EXCLUDED_ARCHS [sdk=iphoneos*]" = x86_64;'],
      ['"KEY[sdk=iphoneos*][config=Release]" = 1;', '"KEY[config = Release] [sdk=iphoneos*]" = 2;'],
      ["EXCLUDED_ARCHS[sdk=iphoneos*] = arm64;", '"EXCLUDED_ARCHS[sdk\t=\tiphoneos*]" = x86_64;'],
    ]) {
      const bad = std(D, "Debug", { inside: [...pair, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`] });
      expect(() => scopeSigning(project([bad, std(R, "Release"), pkg()]), OPTS)).toThrow(/more than once/);
    }
    const ok = std(D, "Debug", {
      inside: ['"EXCLUDED_ARCHS[sdk = iphoneos*]" = arm64;', '"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = x86_64;', `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(scopeSigning(project([ok, std(R, "Release"), pkg()]), OPTS).signed.length).toBe(2);
  });

  it("every dash or minus before an amount is no plan; fullwidth glyphs and spaces read", () => {
    const plan = (line: string) => dumpOf([...TOP, el(line, 300), el("Choose Monthly", 360)]);
    // Synthetic shapes only. Hyphen, soft hyphen, Armenian and Mongolian hyphen, hyphen,
    // nonbreaking hyphen, figure, en, em dash, horizontal bar, hyphen bullet, swung dash,
    // true and heavy minus, superscript and subscript minus, double and long dashes, wave
    // dashes, small em dash, small and fullwidth minus.
    for (const ch of "\u002d\u00ad\u058a\u1806\u2010\u2011\u2012\u2013\u2014\u2015\u2043\u2053\u2212\u2796\u207b\u208b\u2e17\u2e3a\u2e3b\u2e40\u301c\u3030\ufe58\ufe63\uff0d") {
      for (const line of [`${ch} $9.99 a month`, `${ch}$9.99 a month`, `save ${ch} 9 $ a month`, `${ch}\u00a0$9 a month`]) {
        expect(screenProblems("03-paywall-top", plan(line)).length, JSON.stringify(line)).toBeGreaterThan(0);
      }
    }
    for (const line of ["\uff049.99 a month", "$9.99 a\u00a0month", "$9.99 a\u202fmonth", "$9.99\u00a0a month", "\ufe699 a month"]) {
      expect(screenProblems("03-paywall-top", plan(line)), JSON.stringify(line)).toEqual([]);
    }
  });
});
