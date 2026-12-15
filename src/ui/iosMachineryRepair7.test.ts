import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { screenProblems } from "../../scripts/screenshot-gate";
import { scopeSigning } from "../../scripts/ios-signing-scope";
import { judgeBundles } from "../../scripts/ipa-bundle-gate";

// Explicit generous timeout, never the default: these executed machinery tests are the
// production gate, and a busy runner must not fail a correct build on wall clock. Spawned
// stubs carry 60 second bounds of their own, so a hung stub still fails.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR7 ADVERSARIAL CASES. The one buildSettings dictionary and comment
// structure through the signing parser, mapping, scalar, and duplicate stub shapes and the
// undefined nm kind through the symbol CLI, currency balance through the screenshot rules,
// and a bundle named directory through the bundle gate. Synthetic fixtures only.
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
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair7-"));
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

describe("signing settings stand in the one buildSettings dictionary", () => {
  it("refuses all four keys after the dictionary, no dictionary, a renamed one, and two", () => {
    const outside = (id: string, name: string) =>
      std(id, name, { inside: [`PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`], after: KEYS });
    expect(() => scopeSigning(project([outside(D, "Debug"), outside(R, "Release"), pkg()]), OPTS)).toThrow(
      /outside its buildSettings dictionary/,
    );
    const none = (id: string, name: string) =>
      cfg(id, name, at(3, [...KEYS, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`, `name = ${name};`]));
    expect(() => scopeSigning(project([none(D, "Debug"), none(R, "Release"), pkg()]), OPTS)).toThrow(
      /holds 0 buildSettings dictionaries/,
    );
    const renamed = (id: string, name: string) =>
      cfg(
        id,
        name,
        `\t\t\tsettings = {\n${at(4, [...KEYS, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`])}\n\t\t\t};\n\t\t\tname = ${name};`,
      );
    expect(() => scopeSigning(project([renamed(D, "Debug"), renamed(R, "Release"), pkg()]), OPTS)).toThrow(
      /holds 0 buildSettings dictionaries/,
    );
    const twice = (id: string, name: string) =>
      cfg(
        id,
        name,
        `\t\t\tbuildSettings = {\n\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = "${APP}";\n\t\t\t};\n` +
          `\t\t\tbuildSettings = {\n\t\t\t\tOTHER_SETTING = 1;\n\t\t\t};\n\t\t\tname = ${name};`,
      );
    expect(() => scopeSigning(project([twice(D, "Debug"), twice(R, "Release"), pkg()]), OPTS)).toThrow(
      /not exactly one/,
    );
  });

  it("a quoted value is no anchor; a quoted dictionary, identity outside, and watched lines refuse", () => {
    // Repair8, named plainly: the word buildSettings inside a quoted value is string text,
    // and this fixture used to expect a refusal for it. A quoted dictionary key beside the
    // real dictionary still refuses, compact included.
    const spoof = std(D, "Debug", {
      before: ['note = "buildSettings = {";'],
      inside: [`PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(scopeSigning(project([spoof, std(R, "Release"), pkg()]), OPTS).signed.length).toBe(2);
    const quotedDict = std(D, "Debug", {
      before: ['"buildSettings" = {};'],
      inside: [`PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(() => scopeSigning(project([quotedDict, std(R, "Release"), pkg()]), OPTS)).toThrow(/quoted or escaped dictionary key/);
    const bundleOut = std(D, "Debug", { inside: ["OTHER_SETTING = 1;"], after: [`PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`] });
    expect(() => scopeSigning(project([bundleOut, std(R, "Release"), pkg()]), OPTS)).toThrow(
      /PRODUCT_BUNDLE_IDENTIFIER line outside/,
    );
    for (const line of [
      "DEVELOPMENT_TEAM = OLDTEAM123;",
      "CODE_SIGNING_ALLOWED = NO;",
      // The generated form outside its dictionary, which still refuses in any block.
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Development";',
      "PROVISIONING_PROFILE = old;",
      "CODE_SIGN_IDENTITY = ",
    ]) {
      for (const side of ["before", "after"] as const) {
        const bad = std(P, "Release", { bundle: "org.cocoapods.ExpoIap", [side]: [line] });
        expect(() => scopeSigning(project([std(D, "Debug"), std(R, "Release"), bad]), OPTS), `${side} ${line}`).toThrow(
          /outside its buildSettings dictionary/,
        );
      }
    }
  });

  it("refuses watched lines nested in a list or a dictionary, and unplaceable lines", () => {
    const inList = std(D, "Debug", {
      inside: ["OTHER_LDFLAGS = (", "\tCODE_SIGN_STYLE = Automatic;", ");", `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(() => scopeSigning(project([inList, std(R, "Release"), pkg()]), OPTS)).toThrow(/nested in a list/);
    const inDict = std(D, "Debug", {
      inside: ["OTHER = { CODE_SIGN_STYLE = Automatic; };", `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(() => scopeSigning(project([inDict, std(R, "Release"), pkg()]), OPTS)).toThrow(/cannot parse/);
    for (const line of ["a note to self", "*/", "OTHER_SETTING = 1"]) {
      const bad = std(D, "Debug", { inside: [line, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`] });
      expect(() => scopeSigning(project([bad, std(R, "Release"), pkg()]), OPTS), line).toThrow(/cannot place/);
    }
    const quoted = std(D, "Debug", { inside: ['OTHER = "open', 'close";', `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`] });
    expect(() => scopeSigning(project([quoted, std(R, "Release"), pkg()]), OPTS)).toThrow(/quoted string across a line/);
    // The next doors: a quoted, compact, escaped, or same line dictionary, a list left open
    // at the closing, and a second closing line each refuse; a commented dictionary is a comment.
    for (const open of ['\t\t\t"buildSettings" = {', "\t\t\tbuildSettings = {};", "\t\t\tbuildSetting\\U0073 = {", "\t\t\tbuildSettings = { OTHER = 1;"]) {
      const bad = std(D, "Debug", { open });
      expect(() => scopeSigning(project([bad, std(R, "Release"), pkg()]), OPTS), open).toThrow(/buildSettings/);
    }
    const openList = std(D, "Debug", { inside: ["OTHER_LDFLAGS = (", '\t"$(inherited)",', `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`] });
    expect(() => scopeSigning(project([openList, std(R, "Release"), pkg()]), OPTS)).toThrow(/nested|open at a buildSettings boundary/);
    const commented = std(D, "Debug", { before: ["/*", "buildSettings = {", "CODE_SIGN_STYLE = Automatic;", "};", "*/"] });
    expect(scopeSigning(project([commented, std(R, "Release"), pkg()]), OPTS).signed.length).toBe(2);
  });

  it("signs an ordinary generated shape and asserts the four keys inside the dictionary", () => {
    const ordinary = (id: string, name: string) =>
      std(id, name, {
        before: ["baseConfigurationReference = EEEEEEEEEEEEEEEEEEEE0001 /* Pods-LabelLeaf.debug.xcconfig */;"],
        inside: [
          'ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;',
          "CODE_SIGN_STYLE = Automatic; /* generated */",
          '"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;',
          "LIBRARY_SEARCH_PATHS = (",
          '\t"$(inherited)",',
          '\t"\\"$(PODS_CONFIGURATION_BUILD_DIR)/ExpoIap\\""',
          ");",
          "OTHER_LDFLAGS = ( \"$(inherited)\" );",
          'PRODUCT_NAME = "$(TARGET_NAME)";',
          "name = a_build_setting_not_the_configuration;",
          `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`,
        ],
      });
    const r = scopeSigning(project([ordinary(D, "Debug"), ordinary(R, "Release"), pkg()]), OPTS);
    expect(r.signed.map((c) => c.name).sort()).toEqual(["Debug", "Release"]);
    expect(r.baseConfigurationReferences).toBe(2);
    for (const id of [D, R]) {
      const { inside, outside } = parts(r.text, id);
      for (const line of [
        "CODE_SIGN_STYLE = Manual;",
        'CODE_SIGN_IDENTITY = "Apple Distribution";',
        "DEVELOPMENT_TEAM = TEAM123456;",
        'PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store";',
      ]) {
        expect(inside.split(line).length - 1, line).toBe(1);
        expect(outside, line).not.toContain(line);
      }
    }
    // A base reference as a build setting counts nothing; the name is the outside line.
    const insideRef = std(D, "Debug", {
      inside: ["baseConfigurationReference = EEEEEEEEEEEEEEEEEEEE0001;", `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(scopeSigning(project([insideRef, std(R, "Release"), pkg()]), OPTS).baseConfigurationReferences).toBe(0);
  });
});

describe("no signing edit breaks comment structure", () => {
  const bundle = `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`;
  it("refuses a replaced, legacy, or cleared line ending with a block comment opener", () => {
    const cases: Record<string, string[]> = {
      switch: [std(D, "Debug", { inside: ["CODE_SIGN_STYLE = Automatic; /*", "CODE_SIGNING_ALLOWED = NO;", "*/", bundle] }), std(R, "Release"), pkg()],
      legacy: [std(D, "Debug", { inside: ["PROVISIONING_PROFILE = old; /*", "CODE_SIGNING_REQUIRED = NO;", "*/", bundle] }), std(R, "Release"), pkg()],
      cleared: [
        std(D, "Debug"),
        std(R, "Release"),
        std(P, "Release", {
          inside: ["DEVELOPMENT_TEAM = OLDTEAM123; /*", "CODE_SIGNING_ALLOWED = NO;", "*/", 'PRODUCT_BUNDLE_IDENTIFIER = "org.cocoapods.ExpoIap";'],
        }),
      ],
      identity: [std(D, "Debug", { inside: [bundle, "CODE_SIGN_STYLE = Automatic; /*", 'PRODUCT_BUNDLE_IDENTIFIER = "com.example.other";', "*/"] }), std(R, "Release"), pkg()],
      prose: [std(D, "Debug", { inside: ["CODE_SIGN_STYLE = Automatic; /*", "a note to self about signing", "*/", bundle] }), std(R, "Release"), pkg()],
      leadingCloser: [std(D, "Debug", { inside: ["/*", "a note", "*/ CODE_SIGN_STYLE = Automatic;", bundle] }), std(R, "Release"), pkg()],
    };
    for (const [name, blocks] of Object.entries(cases)) {
      expect(() => scopeSigning(project(blocks), OPTS), name).toThrow(/refusing to remove comment structure/);
    }
  });

  it("a complete comment stays editable, and a comment after the opening swallows no key", () => {
    const ok = std(D, "Debug", {
      inside: ["CODE_SIGN_STYLE = Automatic; /* generated */", "PROVISIONING_PROFILE = old; // old", bundle],
    });
    expect(scopeSigning(project([ok, std(R, "Release"), pkg()]), OPTS).legacyCleared).toBe(1);
    const opened = std(D, "Debug", {
      open: "\t\t\tbuildSettings = { /*",
      inside: ["a note", "*/", bundle],
    });
    const r = scopeSigning(project([opened, std(R, "Release"), pkg()]), OPTS);
    const { inside } = parts(r.text, D);
    // The keys stand after the comment closer, in code, inside the dictionary.
    expect(inside.indexOf("CODE_SIGN_STYLE = Manual;")).toBeGreaterThan(inside.indexOf("*/"));
    expect(inside).toContain('PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store";');
  });
});

describe("stub keys at the block's own indentation, and the undefined nm kind", () => {
  const good = "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n";
  const placed = (body: string) => `exports:\n  - targets: [ arm64-ios ]\n${body}  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n`;
  it("executed: a mapping, a scalar, a duplicate, and a nested sequence export nothing", () => {
    const cases: Record<string, string> = {
      nestedMapping: placed("    metadata:\n      symbols: [ _system_thing ]\n"),
      flowMapping: placed("    metadata: { symbols: [ _system_thing ] }\n"),
      flowWeak: placed("    metadata: { weak-symbols: [ _system_thing ] }\n"),
      flowWrapped: placed("    metadata: { symbols:\n      [ _system_thing ] }\n"),
      blockScalar: placed("    note: |\n      symbols: [ _system_thing ]\n"),
      blockScalarWeak: placed("    note: >\n      weak-symbols: [ _system_thing ]\n"),
      plainTight: placed("    note: symbols:[_system_thing]\n"),
      plainSpaced: placed("    note: see symbols: [ _system_thing ]\n"),
      secondSymbols: placed("    symbols: [ _first_thing ]\n    symbols: [ _system_thing ]\n"),
      duplicateTargets:
        "exports:\n  - targets: [ arm64-ios ]\n    targets: [ arm64-ios ]\n    symbols: [ _system_thing ]\n" +
        "  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n",
      nestedTargets:
        "exports:\n  - metadata:\n      targets: [ arm64-ios ]\n    symbols: [ _system_thing ]\n" +
        "  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n",
      nestedSequence: placed("    metadata:\n      - targets: [ arm64-ios ]\n        symbols: [ _system_thing ]\n"),
      flowBlock: good + "  - { targets: [ arm64-ios ], symbols: [ _system_thing ] }\n",
      // Repair19 reads a plain block sequence list under the flow list rules, by brief, so the
      // plain case that stood here now loads and is proved in iosMachineryRepair19.test.ts.
      // A block sequence whose item is itself a list is still no list this parser reads.
      blockSequenceNested: placed("    symbols:\n      - [ _system_thing ]\n"),
      quotedScalar: placed('    note: "symbols: [ _system_thing ]"\n'),
      plainWrapped: placed("    note: see the list\n      symbols: [ _system_thing ]\n"),
      deeperKey: placed("      symbols: [ _system_thing ]\n"),
      trailingJunk: placed("    symbols: [ _system_thing ] junk\n"),
      targetsFlow: "exports:\n  - metadata: { targets: [ arm64-ios ] }\n    symbols: [ _system_thing ]\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n",
    };
    for (const [name, sdk] of Object.entries(cases)) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(SYS), sdk);
        expect(r.status, `${name}: ${r.text}`).toBe(1);
        expect(r.text, name).not.toContain("RESULT: CLEAR");
      });
    }
  });

  it("executed: wrapped tapi lists, unknown keys, and older archs still pass", () => {
    inTemp((dir) => {
      const sdk =
        "tbd-version: 4\ntargets: [ arm64-ios ]\ninstall-name: '/usr/lib/libSystem.B.dylib'\n" +
        "exports:\n  - targets: [ armv7-ios, arm64-ios, arm64e-ios ]\n    flags: [ not_app_extension_safe ]\n" +
        "    note: |\n      symbols: [ _fake_thing ]\n    metadata:\n      symbols: [ _fake_thing ]\n" +
        "    symbols: [ _system_thing, '_second',\n               \"_third\" ]\n    objc-classes: [ WeakThing ]\n" +
        "reexports:\n  - targets: [ arm64-ios ]\n    libraries: [ '/usr/lib/libc.dylib' ]\n";
      const undef = SYS + "         (undefined) external _second (from libSystem)\n         (undefined) external _third (from libSystem)\n";
      const r = runSymbols(dir, GOOD, one(undef), sdk);
      expect(r.status, r.text).toBe(0);
    });
    inTemp((dir) => {
      const sdk = "exports:\n  - archs: [ arm64 ]\n    symbols: [ _system_thing ]\n";
      expect(runSymbols(dir, GOOD, one(SYS), sdk).status).toBe(0);
    });
    inTemp((dir) => {
      // A dash alone, a nested sequence under an unknown key, then the real list.
      const sdk =
        "exports:\n  -\n    targets: [ arm64-ios ]\n    metadata:\n      - one\n      - two\n" +
        "    symbols: [ _system_thing ]\n";
      expect(runSymbols(dir, GOOD, one(SYS), sdk).status).toBe(0);
    });
  });

  it("executed: an undefined non-external line refuses, hidden note or not", () => {
    for (const line of [
      "         (undefined) non-external (was a private external) _system_thing (from libSystem)\n",
      "         (undefined) non-external _system_thing (from libSystem)\n",
      "         (undefined) weak non-external _system_thing (from libSystem)\n",
    ]) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(line));
        expect(r.status, r.text).toBe(1);
        expect(r.text).toContain("non-external undefined");
        expect(existsSync(r.report)).toBe(true);
      });
    }
    inTemp((dir) => expect(runSymbols(dir, GOOD, one(SYS)).status).toBe(0));
  });
});

describe("currency balance and a bundle named directory", () => {
  const plan = (line: string) => dumpOf([...TOP, el(line, 300), el("Choose Monthly", 360)]);
  it("the disclosed bare shapes and dollar prefixes read; a word code bare still does not", () => {
    // Synthetic fixture shapes only: no app price, store answer, or locale is claimed. The
    // bare integer markers are the stated balance, because several storefronts print them.
    for (const line of [
      "9 RON a month", "CAD 9 a month", "9 din a month", "SR 9 a month", "9 Br a month",
      "999 Ft a month", "9 kn a month", "9 lek a month", "CHF9 a month", "9CHF a month",
      "$9.999 a month", "COL$ 9.900 a month", "RD$99 a month", "TT$ 99.99 a month",
    ]) {
      expect(screenProblems("03-paywall-top", plan(line)), line).toEqual([]);
    }
    for (const line of ["9 ALL a month", "TRY 9 a month", "R 9 a month", "$0.00 a month", "XXX 9 a month"]) {
      expect(screenProblems("03-paywall-top", plan(line)).length, line).toBeGreaterThan(0);
    }
  });

  it("a bundle directory counts in the judge, empty, holding files, or any case", () => {
    const base = [
      { name: "Payload/LabelLeaf.app/main.jsbundle", size: 100_000 },
      { name: "Payload/LabelLeaf.app/Info.plist", size: 10 },
      { name: "Payload/LabelLeaf.app/LabelLeaf", size: 10 },
    ];
    expect(judgeBundles(base).problems).toEqual([]);
    for (const extra of [
      [{ name: "Payload/LabelLeaf.app/x.jsbundle/", size: 0 }],
      [{ name: "Payload/LabelLeaf.app/x.jsbundle/", size: 0 }, { name: "Payload/LabelLeaf.app/x.jsbundle/data", size: 5 }],
      [{ name: "Payload/LabelLeaf.app/x.JSBUNDLE/data", size: 5 }],
      [{ name: "Payload/LabelLeaf.app/main.jsbundle/", size: 0 }],
    ]) {
      expect(judgeBundles([...base, ...extra]).problems.length, JSON.stringify(extra)).toBeGreaterThan(0);
    }
    const onlyDir = judgeBundles([
      { name: "Payload/LabelLeaf.app/main.jsbundle/data", size: 200_000 },
      base[1],
      base[2],
    ]);
    expect(onlyDir.bundles).toEqual([{ name: "main.jsbundle", size: 0 }]);
    expect(onlyDir.problems.length).toBeGreaterThan(0);
  });

  it("executed: an empty x.jsbundle folder fails the built app CLI; an appex passes", () => {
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
      const r = built(dir, "x.jsbundle");
      expect(r.status, r.text).toBe(1);
      expect(r.text).toContain("exactly one embedded JavaScript bundle, found 2");
    });
    inTemp((dir) => expect(built(dir, "PlugIns/Share.appex").status).toBe(0));
  });
});
