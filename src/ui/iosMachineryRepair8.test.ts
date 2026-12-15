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

// APPLE MACHINERY, REPAIR8 ADVERSARIAL CASES. The tapi document end, header, and umbrella stub through
// the symbol CLI, escaped identity and duplicated direct keys through the signing parser,
// and paired plans, a separated minus, and digit blocks through the screenshot rules.
// Synthetic fixtures only.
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
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair8-"));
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


describe("the tapi document end, header, and umbrella stub", () => {
  const head4 =
    "--- !tapi-tbd\ntbd-version: 4\ntargets: [ armv7-ios, arm64-ios, arm64e-ios ]\n" +
    "install-name: '/usr/lib/libSystem.B.dylib'\ncurrent-version: 1351\ncompatibility-version: 1\n";
  const arm64 = "  - targets: [ arm64-ios ]\n    symbols: [ _system_thing ]\n";
  const other = "  - targets: [ armv7-ios ]\n    symbols: [ _other_thing ]\n";
  const doc = (sym: string) =>
    `--- !tapi-tbd\ntbd-version: 4\ninstall-name: '/usr/lib/lib${sym}.dylib'\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ ${sym} ]\n...\n`;

  it("executed: exports last, arm64 last, reexports last, and a fuller stub keep the last block", () => {
    const cases: Record<string, string> = {
      oneBlock: head4 + "exports:\n" + arm64 + "...\n",
      trailingSpaces: head4 + "exports:\n" + arm64 + "...   \n\n# done\n",
      arm64Last: head4 + "exports:\n" + other + arm64 + "...\n",
      arm64First: head4 + "exports:\n" + arm64 + other + "...\n",
      reexportsLast:
        head4 + "exports:\n" + other + "reexports:\n  - targets: [ arm64-ios ]\n    libraries: [ '/usr/lib/libc.dylib' ]\n    symbols: [ _system_thing ]\n...\n",
      fuller:
        head4 + "flags: [ not_app_extension_safe ]\nreexports:\n  - targets: [ arm64-ios ]\n    libraries: [ '/usr/lib/libc.dylib' ]\n" +
        "exports:\n  - targets: [ armv7-ios, arm64-ios, arm64e-ios ]\n    symbols: [ _system_thing,\n               '_second' ]\n    objc-classes: [ WeakThing ]\n...\n",
      undefinedsAfter: head4 + "exports:\n" + arm64 + "undefineds:\n  - targets: [ arm64-ios ]\n    symbols: [ _undef ]\n...\n",
      headerAlone: "---\nexports:\n" + arm64 + "...\n",
      noFinalNewline: head4 + "exports:\n" + arm64 + "...",
      crlf: (head4 + "exports:\n" + arm64 + "...\n").replace(/\n/g, "\r\n"),
      endComment: head4 + "exports:\n" + arm64 + "... # end\n",
      directive: "%YAML 1.2\n" + head4 + "exports:\n" + arm64 + "...\n",
      olderTag: "--- !tapi-tbd-v2\narchs: [ arm64 ]\nexports:\n  - archs: [ arm64 ]\n    symbols: [ _system_thing ]\n...\n",
      scalarDots:
        head4 + "exports:\n  - targets: [ arm64-ios ]\n    note: |\n      ...\n      --- !tapi-tbd\n    symbols: [ _system_thing ]\n...\n",
      uuidsFirst:
        head4 + "uuids:\n  - targets: [ arm64-ios ]\n    value: 00000000-0000-0000-0000-000000000000\nexports:\n" + arm64 + "...\n",
    };
    for (const [name, sdk] of Object.entries(cases)) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(SYS), sdk);
        expect(r.status, `${name}: ${r.text}`).toBe(0);
      });
    }
  });

  it("executed: an umbrella stub reads each document, needed symbol in either", () => {
    for (const [name, sdk] of Object.entries({
      neededFirst: doc("_system_thing") + doc("_other_thing"),
      neededSecond: doc("_other_thing") + doc("_system_thing"),
      noEnds:
        "--- !tapi-tbd\ntbd-version: 4\nexports:\n" + arm64 +
        "--- !tapi-tbd\ntbd-version: 4\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n",
      noEndsSecond:
        "--- !tapi-tbd\ntbd-version: 4\nexports:\n  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n" +
        "--- !tapi-tbd\ntbd-version: 4\nexports:\n" + arm64,
      sameKeysEachDocument: doc("_other_thing") + doc("_system_thing"),
    })) {
      inTemp((dir) => {
        const r = runSymbols(dir, GOOD, one(SYS), sdk);
        expect(r.status, `${name}: ${r.text}`).toBe(0);
      });
    }
  });

  it("executed: stray junk, decorated markers, and content after the end export or clear nothing", () => {
    const decoy = "  - targets: [ arm64-ios ]\n    symbols: [ _other_thing ]\n";
    const cases: Record<string, string> = {
      strayJunk: head4 + "exports:\n" + arm64 + "    stray junk here\n" + decoy + "...\n",
      indentedEnd: head4 + "exports:\n" + arm64 + "  ...\n" + decoy,
      decoratedEnd: head4 + "exports:\n" + arm64 + "... junk\n" + decoy,
      fourDots: head4 + "exports:\n" + arm64 + "....\n" + decoy,
      neededAfterEnd: doc("_other_thing") + "exports:\n" + arm64,
      junkAfterEnd: doc("_system_thing") + "stray\n",
      directiveNoHeader: "%YAML 1.2\nexports:\n" + arm64,
      headerFlow: "--- { exports: [] }\nexports:\n" + arm64,
      jsonSecond: doc("_system_thing") + '--- !tapi-tbd\n{ "tbd-version": 5 }\n',
      version5Second: doc("_system_thing") + "--- !tapi-tbd\ntbd-version: 5\nexports:\n" + decoy + "...\n",
      exportsTwice: head4 + "exports:\n" + decoy + "exports:\n" + arm64 + "...\n",
      exportsTwiceGoodFirst: head4 + "exports:\n" + arm64 + "exports:\n" + decoy + "...\n",
      topKeyTwice: head4 + "install-name: '/usr/lib/libOther.dylib'\nexports:\n" + arm64 + "...\n",
      sectionWithValue: head4 + "exports: junk\n" + arm64 + "reexports:\n" + decoy + "...\n",
      undefinedsOnly: head4 + "undefineds:\n" + arm64 + "...\n",
      reexportsTwice: head4 + "reexports:\n" + decoy + "reexports:\n" + arm64 + "...\n",
      endThenBareExports: head4 + "exports:\n" + decoy + "...\nexports:\n" + arm64,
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
});

describe("escaped identity, duplicated direct keys, and ordinary signing shapes", () => {
  it("refuses an escaped bundle identifier or switch, in any block", () => {
    // A third configuration spelling the app id with a unicode escape, an octal escape,
    // an escaped app identity, and an escaped switch each refuse, never compared raw.
    const esc = (bundle: string) => std(P, "Release", { bundle });
    for (const bad of [
      esc("com.gatheringmoss.labellea\\U0066"),
      esc("com.gatheringmoss.labellea\\146"),
      std(D, "Debug", { bundle: "com.gatheringmoss.labellea\\U0066" }),
    ]) {
      const blocks = bad.includes(D) ? [bad, std(R, "Release"), pkg()] : [std(D, "Debug"), std(R, "Release"), bad];
      expect(() => scopeSigning(project(blocks), OPTS)).toThrow(/escaped PRODUCT_BUNDLE_IDENTIFIER/);
    }
    const sw = std(D, "Debug", {
      inside: ['CODE_SIGNING_ALLOWED = "Y\\U0045S";', `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(() => scopeSigning(project([sw, std(R, "Release"), pkg()]), OPTS)).toThrow(/escaped CODE_SIGNING_ALLOWED/);
  });

  it("refuses a second base reference and any duplicated direct key, watched or not", () => {
    const twoRefs = std(D, "Debug", {
      before: [
        "baseConfigurationReference = EEEEEEEEEEEEEEEEEEEE0001 /* a.xcconfig */;",
        "baseConfigurationReference = EEEEEEEEEEEEEEEEEEEE0002 /* b.xcconfig */;",
      ],
    });
    expect(() => scopeSigning(project([twoRefs, std(R, "Release"), pkg()]), OPTS)).toThrow(
      /baseConfigurationReference more than once/,
    );
    for (const inside of [
      ["OTHER_SETTING = 1;", "OTHER_SETTING = 2;", `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
      ["OTHER_SETTING = 1;", '"OTHER_SETTING" = 2;', `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
      ['"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;', '"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = x86_64;', `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
      ["OTHER_SETTING = 1;", '"OTHER\\U005FSETTING" = 2;', `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
      ["OTHER_LDFLAGS = (", '\t"$(inherited)",', ");", "OTHER_LDFLAGS = ( );", `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    ]) {
      expect(() => scopeSigning(project([std(D, "Debug", { inside }), std(R, "Release"), pkg()]), OPTS)).toThrow(
        /more than once/,
      );
    }
    // Different conditions, and the same word inside and outside, stay ordinary.
    const ok = std(D, "Debug", {
      inside: [
        '"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;',
        '"EXCLUDED_ARCHS[sdk=iphoneos*]" = x86_64;',
        "name = a_build_setting;",
        `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`,
      ],
    });
    expect(scopeSigning(project([ok, std(R, "Release"), pkg()]), OPTS).signed.length).toBe(2);
  });

  it("reads a quoted value, CRLF, a space indented dictionary, and a closing comment", () => {
    const quoted = std(D, "Debug", {
      inside: ['NOTE = "buildSettings and CODE_SIGN_STYLE in a string";', `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(scopeSigning(project([quoted, std(R, "Release"), pkg()]), OPTS).signed.length).toBe(2);
    expect(scopeSigning(project().replace(/\n/g, "\r\n"), OPTS).signed.length).toBe(2);
    const spaced = project([std(D, "Debug", { open: "            buildSettings = {" }), std(R, "Release"), pkg()])
      .replace("\t\t\t};\n\t\t\tname = Debug;", "            }; /* buildSettings */\n\t\t\tname = Debug;");
    const r = scopeSigning(spaced, OPTS);
    expect(r.signed.length).toBe(2);
    expect(r.text).toContain("CODE_SIGN_STYLE = Manual;");
    const closing = project().replace("\t\t\t};\n\t\t\tname = Debug;", "\t\t\t}; /* generated */\n\t\t\tname = Debug;");
    expect(scopeSigning(closing, OPTS).signed.length).toBe(2);
    // The named false fails beyond the generated shape stay refusals, safe direction.
    const nested = std(D, "Debug", {
      inside: ["OTHER = {", "\tINNER = 1;", "};", `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(() => scopeSigning(project([nested, std(R, "Release"), pkg()]), OPTS)).toThrow();
    const url = std(D, "Debug", {
      inside: ["NOTE = https://example.invalid/x;", `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`],
    });
    expect(() => scopeSigning(project([url, std(R, "Release"), pkg()]), OPTS)).toThrow();
  });
});

describe("paired plans, a separated minus, and digit blocks", () => {
  const plan = (line: string, choose = "Choose Monthly") => dumpOf([...TOP, el(line, 300), el(choose, 360)]);
  it("a control and a period are paired, never crossed; both plans together pass", () => {
    expect(screenProblems("03-paywall-top", plan("$99 a year", "Choose Monthly")).length).toBeGreaterThan(0);
    expect(screenProblems("03-paywall-top", plan("$9 a month", "Choose Yearly")).length).toBeGreaterThan(0);
    expect(screenProblems("03-paywall-top", plan("$99 a year", "Choose Yearly"))).toEqual([]);
    const both = dumpOf([
      ...TOP, el("$9 a month", 270), el("Choose Monthly", 310), el("$99 a year", 360), el("Choose Yearly", 400),
    ]);
    expect(screenProblems("03-paywall-top", both)).toEqual([]);
  });

  it("Bds$ and non Latin digits read; a minus tight or separated does not", () => {
    // Synthetic fixture shapes only: no app price, store answer, or locale is claimed.
    for (const line of [
      "Bds$9.99 a month", "Bds$ 9 a month", "$٩ a month", "٩٫٩٩ $ a month",
      "$९.९९ a month", "$９ a month", "CHF ๙ a month",
    ]) {
      expect(screenProblems("03-paywall-top", plan(line)), line).toEqual([]);
    }
    for (const line of [
      "- $9.99 a month", "-$9.99 a month", "− $9.99 a month", "– $9.99 a month",
      "- 9 $ a month", "save - $9 a month", "$٠.٠٠ a month", "$0.00 a month",
    ]) {
      expect(screenProblems("03-paywall-top", plan(line)).length, line).toBeGreaterThan(0);
    }
  });
});
