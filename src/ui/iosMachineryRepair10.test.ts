import { describe, expect, it, vi } from "vitest";
import { scopeSigning, signingReport, SIGNING_KEYS } from "../../scripts/ios-signing-scope";

// Explicit generous timeout, never the default: these executed machinery tests are the
// production gate, and a busy runner must not fail a correct build on wall clock.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR10. The first real build run, GitHub run 49463892395 on
// December 14, 2026, branch labelleaf-vc4 at 7b9541c2aec36732274d71c9345630528273994d,
// store build number 1, build number 2, upload off, failed closed at the signing scope step:
// configuration Debug carries a conditional signing key CODE_SIGN_IDENTITY[...], refusing to
// edit. No IPA was produced. These fixtures cover the one generated form that is now removed
// and counted, a direct CODE_SIGN_IDENTITY[sdk=iphoneos*] line with a plain value in an
// eligible Debug or Release app or project level configuration, and every conditional shape
// around it that still refuses. Hand made fixtures prove no runner archive, codesign, IPA,
// simulator, phone, printer, purchase, restore, or review.

const APP = "com.gatheringmoss.labelleaf";
const OPTS = { bundleId: APP, profile: "LabelLeaf App Store", team: "TEAM123456" };
const GENERATED = '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone Developer";';

interface Cfg {
  id: string;
  name: string;
  inside: string[];
  before?: string[];
  after?: string[];
  /** Null omits the name line, so only the header comment names the block. */
  nameLine?: string | null;
}

const at = (tabs: number, lines: string[]) => lines.map((l) => "\t".repeat(tabs) + l);
const block = (c: Cfg) =>
  [
    "",
    `\t\t${c.id} /* ${c.name} */ = {`,
    "\t\t\tisa = XCBuildConfiguration;",
    ...at(3, c.before ?? []),
    "\t\t\tbuildSettings = {",
    ...at(4, c.inside),
    "\t\t\t};",
    ...at(3, c.after ?? []),
    ...(c.nameLine === null ? [] : [`\t\t\t${c.nameLine ?? `name = ${c.name};`}`]),
    "\t\t};",
  ].join("\n");

// Repair11: no bundle is not proof of project level, so a fixture carrying a D block carries
// the real ownership objects too, the one PBXProject resolving through its buildConfigurationList
// to the XCConfigurationList naming those blocks.
// Repair13: that graph is closed, so the fixture carries the whole of it and not the
// project list alone. The plain rootObject in the project text names this PBXProject, each
// list is named by exactly one buildConfigurationList, every configuration present is owned exactly once, the
// app configurations stand in one list under one PBXNativeTarget, and the project targets
// list names exactly the target objects built here.
const ownership = (configs: Cfg[]) => {
  const level = configs.filter((c) => c.id.startsWith("D"));
  if (level.length === 0) return "";
  const app = configs.filter((c) => c.id.startsWith("A"));
  const rest = configs.filter((c) => !level.includes(c) && !app.includes(c));
  const groups = [app, ...[...new Set(rest.map((c) => c.id[0]))].map((k) => rest.filter((c) => c.id[0] === k))]
    .filter((g) => g.length > 0);
  const listId = (n: number) => "11111111111111111111" + String(n).padStart(4, "0");
  const targetId = (n: number) => "22222222222222222222" + String(n).padStart(4, "0");
  const list = (x: string, ids: string[]) =>
    `\t\t${x} /* Build configuration list */ = {\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n` +
    ids.map((id) => `\t\t\t\t${id} /* configuration */,\n`).join("") +
    `\t\t\t);\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t};\n`;
  return (
    `\n/* Begin PBXProject section */\n\t\tFFFFFFFFFFFFFFFFFFFF0001 /* Project object */ = {\n\t\t\tisa = PBXProject;\n` +
    `\t\t\tbuildConfigurationList = ${listId(1)} /* Build configuration list for PBXProject "LabelLeaf" */;\n` +
    `\t\t\tcompatibilityVersion = "Xcode 14.0";\n\t\t\ttargets = (\n` +
    groups.map((_, i) => `\t\t\t\t${targetId(i + 1)} /* target */,\n`).join("") +
    `\t\t\t);\n\t\t};\n/* End PBXProject section */\n/* Begin PBXNativeTarget section */\n` +
    groups.map((_, i) =>
      `\t\t${targetId(i + 1)} /* target */ = {\n\t\t\tisa = PBXNativeTarget;\n` +
      `\t\t\tbuildConfigurationList = ${listId(i + 2)} /* Build configuration list */;\n\t\t\tname = Target${i + 1};\n\t\t};\n`).join("") +
    `/* End PBXNativeTarget section */\n/* Begin XCConfigurationList section */\n` +
    list(listId(1), level.map((c) => c.id)) +
    groups.map((g, i) => list(listId(i + 2), g.map((c) => c.id))).join("") +
    `/* End XCConfigurationList section */\n`
  );
};
const project = (configs: Cfg[]) =>
  `{\n\tobjects = {\n/* Begin XCBuildConfiguration section */${configs.map(block).join("")}\n/* End XCBuildConfiguration section */${ownership(configs)}\t};\n\trootObject = FFFFFFFFFFFFFFFFFFFF0001 /* Project object */;\n}\n`;

const appCfg = (id: string, name: string, extra: string[] = [], over: Partial<Cfg> = {}): Cfg => ({
  id,
  name,
  inside: [
    "CODE_SIGN_STYLE = Automatic;",
    ...extra,
    `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`,
    'PRODUCT_NAME = "$(TARGET_NAME)";',
  ],
  ...over,
});
const DEBUG = (extra: string[] = [], over: Partial<Cfg> = {}) => appCfg("AAAAAAAAAAAAAAAAAAAA0001", "Debug", extra, over);
const RELEASE = (extra: string[] = [], over: Partial<Cfg> = {}) => appCfg("AAAAAAAAAAAAAAAAAAAA0002", "Release", extra, over);
const PKG = (extra: string[] = [], over: Partial<Cfg> = {}): Cfg => ({
  id: "BBBBBBBBBBBBBBBBBBBB0002",
  name: "Release",
  inside: ["CODE_SIGN_STYLE = Automatic;", ...extra, 'PRODUCT_BUNDLE_IDENTIFIER = "org.cocoapods.ExpoIap";'],
  ...over,
});
const LEVEL = (id: string, name: string, extra: string[] = [], over: Partial<Cfg> = {}): Cfg => ({
  id,
  name,
  inside: ["ALWAYS_SEARCH_USER_PATHS = NO;", ...extra],
  ...over,
});
const run = (configs: Cfg[]) => scopeSigning(project(configs), OPTS);
const count = (text: string, needle: string) => text.split(needle).length - 1;

function configBlock(text: string, id: string): string {
  const start = text.indexOf(`${id} /*`);
  expect(start, `no configuration ${id}`).toBeGreaterThan(-1);
  return text.slice(start, text.indexOf("\n\t\t};\n", start));
}

describe("the realistic Expo generated project shape", () => {
  const projectSettings = (debug: boolean) => [
    "ALWAYS_SEARCH_USER_PATHS = NO;",
    "CLANG_ANALYZER_NONNULL = YES;",
    "CLANG_CXX_LANGUAGE_STANDARD = \"gnu++20\";",
    "CLANG_ENABLE_MODULES = YES;",
    "CLANG_ENABLE_OBJC_ARC = YES;",
    "CODE_SIGN_STYLE = Automatic;",
    'COPY_PHASE_STRIP = NO;',
    ...(debug
      ? [
          "GCC_OPTIMIZATION_LEVEL = 0;",
          "GCC_PREPROCESSOR_DEFINITIONS = (",
          '\t"DEBUG=1",',
          '\t"$(inherited)",',
          ");",
          "ONLY_ACTIVE_ARCH = YES;",
        ]
      : ["DEBUG_INFORMATION_FORMAT = \"dwarf-with-dsym\";", "ENABLE_NS_ASSERTIONS = NO;", "VALIDATE_PRODUCT = YES;"]),
    GENERATED,
    "IPHONEOS_DEPLOYMENT_TARGET = 15.5;",
    "MTL_FAST_MATH = YES;",
    "SDKROOT = iphoneos;",
    "SWIFT_VERSION = 5.0;",
    "WARNING_CFLAGS = (",
    '\t"$(inherited)",',
    '\t"-Wno-shorten-64-to-32",',
    ");",
  ];
  const appSettings = (debug: boolean) => [
    "ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;",
    "CODE_SIGN_STYLE = Automatic;",
    "CURRENT_PROJECT_VERSION = 2;",
    "ENABLE_BITCODE = NO;",
    "INFOPLIST_FILE = LabelLeaf/Info.plist;",
    "IPHONEOS_DEPLOYMENT_TARGET = 15.5;",
    "LD_RUNPATH_SEARCH_PATHS = (",
    '\t"$(inherited)",',
    '\t"@executable_path/Frameworks",',
    ");",
    "MARKETING_VERSION = 1.1.0;",
    `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`,
    'PRODUCT_NAME = "$(TARGET_NAME)";',
    ...(debug ? ["SWIFT_ACTIVE_COMPILATION_CONDITIONS = DEBUG;"] : []),
    "SWIFT_VERSION = 5.0;",
    "TARGETED_DEVICE_FAMILY = 1;",
  ];
  const configs: Cfg[] = [
    { id: "DDDDDDDDDDDDDDDDDDDD0001", name: "Debug", inside: projectSettings(true) },
    { id: "DDDDDDDDDDDDDDDDDDDD0002", name: "Release", inside: projectSettings(false) },
    {
      id: "AAAAAAAAAAAAAAAAAAAA0001",
      name: "Debug",
      before: ["baseConfigurationReference = EEEEEEEEEEEEEEEEEEEE0001 /* Pods-LabelLeaf.debug.xcconfig */;"],
      inside: appSettings(true),
    },
    {
      id: "AAAAAAAAAAAAAAAAAAAA0002",
      name: "Release",
      before: ["baseConfigurationReference = EEEEEEEEEEEEEEEEEEEE0002 /* Pods-LabelLeaf.release.xcconfig */;"],
      inside: appSettings(false),
    },
    {
      id: "BBBBBBBBBBBBBBBBBBBB0002",
      name: "Release",
      inside: [
        'CODE_SIGN_IDENTITY = "Apple Development";',
        "CODE_SIGN_STYLE = Automatic;",
        "DEVELOPMENT_TEAM = OLDTEAM123;",
        'PRODUCT_BUNDLE_IDENTIFIER = "org.cocoapods.ExpoIap";',
        "PROVISIONING_PROFILE = oldprofile;",
        'PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store";',
        "SKIP_INSTALL = YES;",
      ],
    },
  ];

  it("removes both project level conditionals, signs only the app, and clears the package", () => {
    const r = run(configs);
    expect(r.generatedConditionalIdentityCleared).toBe(2);
    expect(r.legacyCleared).toBe(1);
    expect(r.baseConfigurationReferences).toBe(2);
    expect(r.signed.map((c) => c.id)).toEqual(["AAAAAAAAAAAAAAAAAAAA0001", "AAAAAAAAAAAAAAAAAAAA0002"]);
    expect(r.cleared.map((c) => c.id)).toEqual([
      "DDDDDDDDDDDDDDDDDDDD0001",
      "DDDDDDDDDDDDDDDDDDDD0002",
      "BBBBBBBBBBBBBBBBBBBB0002",
    ]);
    // No conditional of any kind and no legacy profile survive this fixture.
    expect(r.text).not.toContain("[sdk=");
    expect(r.text).not.toContain("iPhone Developer");
    expect(r.text).not.toContain("PROVISIONING_PROFILE =");
    expect(r.text).not.toContain("OLDTEAM123");
    for (const id of ["AAAAAAAAAAAAAAAAAAAA0001", "AAAAAAAAAAAAAAAAAAAA0002"]) {
      const b = configBlock(r.text, id);
      expect(b).toContain("CODE_SIGN_STYLE = Manual;");
      expect(b).toContain('CODE_SIGN_IDENTITY = "Apple Distribution";');
      expect(b).toContain("DEVELOPMENT_TEAM = TEAM123456;");
      expect(b).toContain('PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store";');
      expect(b).toContain(`PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`);
      expect(b).not.toContain("Automatic");
    }
    for (const line of [
      "CODE_SIGN_STYLE = Manual;",
      'CODE_SIGN_IDENTITY = "Apple Distribution";',
      "DEVELOPMENT_TEAM = TEAM123456;",
      'PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store";',
    ]) {
      expect(count(r.text, line), line).toBe(2);
    }
    for (const id of ["DDDDDDDDDDDDDDDDDDDD0001", "DDDDDDDDDDDDDDDDDDDD0002", "BBBBBBBBBBBBBBBBBBBB0002"]) {
      const b = configBlock(r.text, id);
      for (const key of SIGNING_KEYS) expect(b, `${id} ${key}`).not.toContain(key);
    }
    // Ordinary generated settings and lists stand as they were.
    expect(r.text).toContain('"DEBUG=1",');
    expect(r.text).toContain('"@executable_path/Frameworks",');
    expect(r.text).toContain("SDKROOT = iphoneos;");
    const report = signingReport("project.pbxproj", r, OPTS);
    expect(report).toContain("generated conditional identity disposition");
    expect(report).toContain("2 removed in this run");
    expect(report).toContain("No conditional watched key or escaped watched key survives the readback");
    expect(report).toContain("no IPA, archive, codesign, simulator, phone, printer, purchase, restore, or review is proved");
    // A rerun finds no conditional left and does not drift.
    const again = scopeSigning(r.text, OPTS);
    expect(again.text).toBe(r.text);
    expect(again.generatedConditionalIdentityCleared).toBe(0);
  });
});

describe("the one generated form in every eligible place", () => {
  it("conditional in app Debug and Release, quoted and unquoted, beside project level", () => {
    const r = run([
      LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", [GENERATED]),
      DEBUG([GENERATED]),
      RELEASE(['CODE_SIGN_IDENTITY[sdk=iphoneos*] = "Apple Development";']),
      PKG(),
    ]);
    expect(r.generatedConditionalIdentityCleared).toBe(3);
    expect(r.text).not.toContain("[sdk=");
    expect(count(r.text, 'CODE_SIGN_IDENTITY = "Apple Distribution";')).toBe(2);
  });

  it("plain plus recognized conditional, in either order, ends at the exact manual identity", () => {
    for (const extra of [
      ['CODE_SIGN_IDENTITY = "iPhone Developer";', GENERATED],
      [GENERATED, 'CODE_SIGN_IDENTITY = "iPhone Developer";'],
    ]) {
      const r = run([DEBUG(extra), RELEASE(), PKG()]);
      expect(r.generatedConditionalIdentityCleared).toBe(1);
      expect(count(configBlock(r.text, "AAAAAAAAAAAAAAAAAAAA0001"), "CODE_SIGN_IDENTITY")).toBe(1);
      expect(configBlock(r.text, "AAAAAAAAAAAAAAAAAAAA0001")).toContain('CODE_SIGN_IDENTITY = "Apple Distribution";');
    }
    // A plain identity at project level beside the conditional is cleared with it.
    const r = run([DEBUG(), RELEASE(), LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", ['CODE_SIGN_IDENTITY = "iPhone Developer";', GENERATED])]);
    expect(r.generatedConditionalIdentityCleared).toBe(1);
    expect(configBlock(r.text, "DDDDDDDDDDDDDDDDDDDD0001")).not.toContain("CODE_SIGN_IDENTITY");
  });

  it("a complete trailing comment and plain values read, raw condition exact since repair11", () => {
    const lines = [
      `${GENERATED} /* generated */`,
      `${GENERATED} // generated`,
      'CODE_SIGN_IDENTITY[sdk=iphoneos*] = Developer;',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "";',
    ];
    for (const line of lines) {
      const r = run([DEBUG([line]), RELEASE(), PKG()]);
      expect(r.generatedConditionalIdentityCleared, line).toBe(1);
      expect(r.text, line).not.toContain("[sdk");
    }
  });

  it("an ordinary conditional key is no watched key and stands", () => {
    const r = run([DEBUG([GENERATED, '"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;']), RELEASE(), PKG()]);
    expect(r.generatedConditionalIdentityCleared).toBe(1);
    expect(r.text).toContain('"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;');
    expect(r.text).not.toContain("CODE_SIGN_IDENTITY[sdk=");
  });

  it("a CRLF project reads the same and is written back with plain line endings", () => {
    const crlf = project([DEBUG([GENERATED]), RELEASE(), PKG()]).replaceAll("\n", "\r\n");
    const r = scopeSigning(crlf, OPTS);
    expect(r.generatedConditionalIdentityCleared).toBe(1);
    expect(r.text).not.toContain("\r");
    expect(r.text).not.toContain("[sdk=");
  });

  it("a quoted explicit name reads, and no conditional anywhere counts zero", () => {
    const level = LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", [GENERATED], { nameLine: 'name = "Debug";' });
    expect(run([DEBUG(), RELEASE(), level]).generatedConditionalIdentityCleared).toBe(1);
    expect(run([DEBUG(), RELEASE(), PKG()]).generatedConditionalIdentityCleared).toBe(0);
  });
});

describe("every other conditional watched key still fails closed", () => {
  it("other SDKs, simulator, config, arch, several conditions, and near spellings refuse", () => {
    const lines = [
      '"CODE_SIGN_IDENTITY[sdk=iphonesimulator*]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk=macosx*]" = "Mac Developer";',
      '"CODE_SIGN_IDENTITY[sdk=watchos*]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[config=Debug]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[arch=arm64]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*][config=Debug]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[config=Debug][sdk=iphoneos*]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*][sdk=iphoneos*]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos**]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk=IPHONEOS*]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[SDK=iphoneos*]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos* ]extra" = "iPhone Developer";',
    ];
    for (const line of lines) {
      expect(() => run([DEBUG([line]), RELEASE(), PKG()]), line).toThrow(/conditional|cannot parse/);
      const level = LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", [line]);
      expect(() => run([DEBUG(), RELEASE(), level]), `level ${line}`).toThrow(/conditional|cannot parse/);
    }
  });

  it("conditional style, team, profile, legacy, bundle id, and switches refuse", () => {
    const lines = [
      '"CODE_SIGN_STYLE[sdk=iphoneos*]" = Automatic;',
      '"DEVELOPMENT_TEAM[sdk=iphoneos*]" = TEAM123456;',
      '"PROVISIONING_PROFILE_SPECIFIER[sdk=iphoneos*]" = "LabelLeaf App Store";',
      '"PROVISIONING_PROFILE[sdk=iphoneos*]" = oldprofile;',
      '"PRODUCT_BUNDLE_IDENTIFIER[sdk=iphoneos*]" = "com.example.other";',
      '"CODE_SIGNING_ALLOWED[sdk=iphoneos*]" = NO;',
      '"CODE_SIGNING_REQUIRED[sdk=iphoneos*]" = NO;',
      '"CODE_SIGNING_ALLOWED[sdk=iphoneos*]" = YES;',
    ];
    for (const line of lines) {
      expect(() => run([DEBUG([line]), RELEASE(), PKG()]), line).toThrow(/conditional/);
      // Beside the recognized identity too: one allowance excuses nothing else.
      expect(() => run([DEBUG([GENERATED, line]), RELEASE(), PKG()]), `beside ${line}`).toThrow(/conditional/);
    }
  });

  it("a duplicated recognized conditional refuses in any spelling", () => {
    const pairs = [
      [GENERATED, GENERATED],
      [GENERATED, '"CODE_SIGN_IDENTITY[ sdk = iphoneos* ]" = "Apple Development";'],
      [GENERATED, 'CODE_SIGN_IDENTITY[sdk=iphoneos*] = "Apple Development";'],
      ['CODE_SIGN_IDENTITY[sdk=iphoneos*] = "Apple Development";', GENERATED],
    ];
    for (const pair of pairs) {
      expect(() => run([DEBUG(pair), RELEASE(), PKG()]), pair.join(" ")).toThrow(/more than once|conditional/);
      const level = LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", pair);
      expect(() => run([DEBUG(), RELEASE(), level]), `level ${pair.join(" ")}`).toThrow(/more than once|conditional/);
    }
  });

  it("escaped key, condition, or value, variable values, and unplain values refuse", () => {
    const lines = [
      '"CODE_SIGN_\\U0049DENTITY[sdk=iphoneos*]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk\\U003diphoneos*]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos\\U002A]" = "iPhone Developer";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone \\U0044eveloper";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone \\104eveloper";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "$(CODE_SIGN_IDENTITY)";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "${CODE_SIGN_IDENTITY}";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "$CODE_SIGN_IDENTITY";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "$(inherited)";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = ;',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = iPhone Developer;',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone\tDeveloper";',
    ];
    for (const line of lines) {
      expect(() => run([DEBUG([line]), RELEASE(), PKG()]), line).toThrow(/conditional|cannot parse/);
    }
  });

  it("foreign, strangely named, unnamed, and ambiguous locations refuse", () => {
    expect(() => run([DEBUG(), RELEASE(), PKG([GENERATED])])).toThrow(/conditional signing key CODE_SIGN_IDENTITY/);
    const tests: Cfg = {
      id: "CCCCCCCCCCCCCCCCCCCC0001",
      name: "Debug",
      inside: [GENERATED, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}.tests";`],
    };
    expect(() => run([DEBUG(), RELEASE(), tests])).toThrow(/conditional/);
    for (const name of ["Beta", "Profile", "debug", "Debug2"]) {
      const level = LEVEL("DDDDDDDDDDDDDDDDDDDD0001", name, [GENERATED]);
      expect(() => run([DEBUG(), RELEASE(), level]), name).toThrow(/conditional/);
    }
    // The header comment says Debug and the explicit name says Beta: the name line governs.
    const spoof = LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", [GENERATED], { nameLine: "name = Beta;" });
    expect(() => run([DEBUG(), RELEASE(), spoof])).toThrow(/conditional/);
    // No name line at all is ambiguous however the comment reads, app and project level alike.
    expect(() => run([DEBUG(), RELEASE(), LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", [GENERATED], { nameLine: null })])).toThrow(/conditional/);
    expect(() => run([DEBUG([GENERATED], { nameLine: null }), RELEASE(), PKG()])).toThrow(/conditional/);
    // An empty or variable bundle id is a foreign bundle, never no bundle and never the app.
    for (const bundle of ['PRODUCT_BUNDLE_IDENTIFIER = "";', 'PRODUCT_BUNDLE_IDENTIFIER = "$(PRODUCT_BUNDLE_IDENTIFIER)";']) {
      const level = LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", [GENERATED, bundle]);
      expect(() => run([DEBUG(), RELEASE(), level]), bundle).toThrow(/conditional/);
    }
    // A duplicated bundle id or name refuses whatever the conditional read said.
    expect(() => run([DEBUG([GENERATED, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`]), RELEASE(), PKG()])).toThrow(/more than once/);
    expect(() => run([DEBUG([GENERATED], { after: ["name = Debug;"] }), RELEASE(), PKG()])).toThrow(/more than once/);
    // An escaped bundle id beside the conditional refuses raw comparison.
    const escaped = LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", [
      GENERATED,
      'PRODUCT_BUNDLE_IDENTIFIER = "com.gatheringmoss.labellea\\U0066";',
    ]);
    expect(() => run([DEBUG(), RELEASE(), escaped])).toThrow(/conditional|escaped/);
  });

  it("nested, outside the dictionary, outside any block, and unparseable lines refuse", () => {
    const inList = DEBUG(["OTHER_LDFLAGS = (", `\t${GENERATED}`, ");"]);
    expect(() => run([inList, RELEASE(), PKG()])).toThrow(/nested in a list/);
    for (const side of ["before", "after"] as const) {
      expect(() => run([DEBUG([], { [side]: [GENERATED] }), RELEASE(), PKG()]), side).toThrow(/outside its buildSettings/);
      const level = LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", [], { [side]: [GENERATED] });
      expect(() => run([DEBUG(), RELEASE(), level]), `level ${side}`).toThrow(/outside its buildSettings/);
    }
    const stray = project([DEBUG(), RELEASE(), PKG()]).replace(
      "/* End XCBuildConfiguration section */",
      `\t\t\t\t${GENERATED}\n/* End XCBuildConfiguration section */`,
    );
    expect(() => scopeSigning(stray, OPTS)).toThrow(/could not be parsed/);
    const lines = [
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone Developer"',
      '"CODE_SIGN_IDENTITY [sdk=iphoneos*]" = "iPhone Developer";',
      `${GENERATED} CODE_SIGN_STYLE = Automatic;`,
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" "iPhone Developer";',
    ];
    for (const line of lines) {
      expect(() => run([DEBUG([line]), RELEASE(), PKG()]), line).toThrow(/cannot parse|cannot place|conditional/);
    }
  });

  it("no removal breaks comment or quote structure open", () => {
    // A trailing opener and a leading closer on the recognized line refuse whole.
    expect(() => run([DEBUG([`${GENERATED} /* open`, "*/"]), RELEASE(), PKG()])).toThrow(/comment structure/);
    expect(() => run([DEBUG(["/* open", `*/ ${GENERATED}`]), RELEASE(), PKG()])).toThrow(/comment structure/);
    const level = LEVEL("DDDDDDDDDDDDDDDDDDDD0001", "Debug", [`${GENERATED} /* open`, "*/"]);
    expect(() => run([DEBUG(), RELEASE(), level])).toThrow(/comment structure/);
    // A quoted string carried across a line refuses before any edit.
    expect(() => run([DEBUG([GENERATED, 'OTHER = "open', 'close";']), RELEASE(), PKG()])).toThrow(/quoted string across a line/);
    // The same line inside a multiline comment is a comment: nothing counted, nothing removed.
    const commented = run([DEBUG(["/*", GENERATED, "*/"]), RELEASE(), PKG()]);
    expect(commented.generatedConditionalIdentityCleared).toBe(0);
    expect(commented.text).toContain(GENERATED);
    expect(commented.signed.length).toBe(2);
  });
});
