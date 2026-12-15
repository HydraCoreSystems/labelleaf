import { describe, expect, it, vi } from "vitest";
import { scopeSigning, signingReport } from "../../scripts/ios-signing-scope";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR11. Repair10 failed both blind audits. The probes executed there are
// executed here: ordinary character escapes in watched keys, no bundle treated as project
// level, whitespace and comment normalization of the one condition, and a C1 control in the
// plain value. The first real build run stays as written: GitHub run 49463892395 on
// December 14, 2026, branch labelleaf-vc4 at 7b9541c2aec36732274d71c9345630528273994d, store
// build number 1, build number 2, upload off, failed closed on a Debug conditional
// CODE_SIGN_IDENTITY, no IPA. Hand made fixtures prove no runner, archive, codesign, IPA,
// simulator, phone, printer, purchase, restore, or review.

const APP = "com.gatheringmoss.labelleaf";
const OPTS = { bundleId: APP, profile: "LabelLeaf App Store", team: "TEAM123456" };
const GEN = '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone Developer";';
const A1 = "AAAAAAAAAAAAAAAAAAAA0001", A2 = "AAAAAAAAAAAAAAAAAAAA0002";
const B2 = "BBBBBBBBBBBBBBBBBBBB0002", C1 = "CCCCCCCCCCCCCCCCCCCC0001";
const D1 = "DDDDDDDDDDDDDDDDDDDD0001", D2 = "DDDDDDDDDDDDDDDDDDDD0002", D3 = "DDDDDDDDDDDDDDDDDDDD0003";
const PROJ = "FFFFFFFFFFFFFFFFFFFF0001", PLIST = "111111111111111111110001";
const ALIST = "111111111111111111110002", BLIST = "111111111111111111110003";
const T1 = "222222222222222222220001", T2 = "222222222222222222220002";

interface Cfg { id: string; name: string; inside: string[]; before?: string[]; nameLine?: string | null }
const at = (n: number, ls: string[]) => ls.map((l) => "\t".repeat(n) + l);
const block = (c: Cfg) => ["", `\t\t${c.id} /* ${c.name} */ = {`, "\t\t\tisa = XCBuildConfiguration;",
  ...at(3, c.before ?? []), "\t\t\tbuildSettings = {", ...at(4, c.inside), "\t\t\t};",
  ...(c.nameLine === null ? [] : [`\t\t\t${c.nameLine ?? `name = ${c.name};`}`]), "\t\t};"].join("\n");
const listObj = (id: string, ids: string[], label = "Build configuration list") =>
  `\t\t${id} /* ${label} */ = {\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n` +
  ids.map((x) => `\t\t\t\t${x} /* configuration */,\n`).join("") +
  `\t\t\t);\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t};\n`;
// Repair13: the fixture graph is closed as the proof now demands. The plain rootObject
// below names this PBXProject, its targets list names exactly the targets a case builds,
// and ownership carries the app list under its one native target beside the project list,
// so no configuration stands unowned and no list shared or unreferenced in a good fixture.
const projObj = (list = PLIST, extra = "", targets: string[] = [T1]) =>
  `\t\t${PROJ} /* Project object */ = {\n\t\t\tisa = PBXProject;\n\t\t\tattributes = {\n\t\t\t\tBuildIndependentTargetsInParallel = 1;\n\t\t\t};\n\t\t\tbuildConfigurationList = ${list} /* Build configuration list for PBXProject "LabelLeaf" */;\n${extra}\t\t\tcompatibilityVersion = "Xcode 14.0";\n\t\t\ttargets = (\n${targets.map((x) => `\t\t\t\t${x} /* target */,\n`).join("")}\t\t\t);\n\t\t};\n`;
const targetObj = (id: string, list: string) =>
  `\t\t${id} /* LabelLeaf */ = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildConfigurationList = ${list} /* Build configuration list for PBXNativeTarget "LabelLeaf" */;\n\t\t\tname = LabelLeaf;\n\t\t};\n`;
const ownership = (ids: string[], extra = "", targets: string[] = [T1]) =>
  `\n/* Begin PBXProject section */\n${projObj(PLIST, "", targets)}/* End PBXProject section */\n/* Begin XCConfigurationList section */\n${listObj(PLIST, ids, 'Build configuration list for PBXProject "LabelLeaf"')}${listObj(ALIST, [A1, A2])}${extra}/* End XCConfigurationList section */\n${targetObj(T1, ALIST)}`;
const project = (configs: Cfg[], outside = "") =>
  `{\n\tobjects = {\n/* Begin XCBuildConfiguration section */${configs.map(block).join("")}\n/* End XCBuildConfiguration section */${outside}\t};\n\trootObject = ${PROJ} /* Project object */;\n}\n`;
const app = (id: string, name: string, extra: string[] = [], over: Partial<Cfg> = {}): Cfg => ({
  id, name, inside: ["CODE_SIGN_STYLE = Automatic;", ...extra, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`], ...over });
const DEBUG = (e: string[] = [], o: Partial<Cfg> = {}) => app(A1, "Debug", e, o);
const RELEASE = (e: string[] = []) => app(A2, "Release", e);
const PKG = (e: string[] = []): Cfg => ({ id: B2, name: "Release",
  inside: ["CODE_SIGN_STYLE = Automatic;", ...e, 'PRODUCT_BUNDLE_IDENTIFIER = "org.cocoapods.ExpoIap";'] });
const level = (id: string, name: string, e: string[] = [], o: Partial<Cfg> = {}): Cfg => ({
  id, name, inside: ["ALWAYS_SEARCH_USER_PATHS = NO;", ...e], ...o });
const run = (configs: Cfg[], outside = "") => scopeSigning(project(configs, outside), OPTS);
const count = (t: string, n: string) => t.split(n).length - 1;

describe("repair11 realistic Expo shape with real ownership objects", () => {
  it("project, app, and package lists resolve, only the app is signed, rerun is byte identical", () => {
    const outside = ownership([D1, D2], listObj(BLIST, [B2]), [T1, T2]) + targetObj(T2, BLIST);
    const r = run([
      level(D1, "Debug", ["CODE_SIGN_STYLE = Automatic;", GEN, "SDKROOT = iphoneos;"]),
      level(D2, "Release", [GEN]),
      DEBUG(['"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;'], { before: ["baseConfigurationReference = EEEEEEEEEEEEEEEEEEEE0001 /* Pods-LabelLeaf.debug.xcconfig */;"] }),
      RELEASE([GEN]),
      PKG(["PROVISIONING_PROFILE = old;", "SKIP_INSTALL = YES;"]),
    ], outside);
    expect(r.generatedConditionalIdentityCleared).toBe(3);
    expect(r.legacyCleared).toBe(1);
    expect(r.signed.map((c) => c.id)).toEqual([A1, A2]);
    expect(count(r.text, 'CODE_SIGN_IDENTITY = "Apple Distribution";')).toBe(2);
    expect(r.text).not.toContain("CODE_SIGN_IDENTITY[sdk=");
    expect(r.text).toContain('"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;');
    const report = signingReport("project.pbxproj", r, OPTS);
    expect(report).toContain("PBXProject buildConfigurationList resolves");
    expect(report).toContain("C1 control");
    expect(scopeSigning(r.text, OPTS).text).toBe(r.text);
  });
  it("no proof is demanded when no no bundle conditional needs it", () => {
    expect(run([DEBUG([GEN]), RELEASE(), level(D1, "Debug")]).generatedConditionalIdentityCleared).toBe(1);
    expect(run([DEBUG(), RELEASE(), level(D1, "Debug", ["CODE_SIGNING_ALLOWED = NO;"])]).text)
      .toContain("CODE_SIGNING_ALLOWED = NO;");
  });
});

describe("repair11 ordinary escapes in watched keys fail closed", () => {
  it("every audit escape probe refuses, alone, beside the exact line, and in a foreign block", () => {
    const lines = [
      '"CODE\\_SIGN_IDENTITY[sdk=iphoneos*]" = "X";',
      '"CODE_SIGN_IDENTIT\\Y[sdk=iphoneos*]" = "X";',
      '"CODE\\_SIGN_IDENTITY[sdk=iphonesimulator*]" = "X";',
      '"CODE\\_SIGN_STYLE[sdk=iphoneos*]" = Automatic;',
      '"PROVISIONING\\_PROFILE[sdk=iphoneos*]" = old;',
      '"PROVISIONING\\_PROFILE" = old;',
      '"DEVELOPMENT\\_TEAM" = OLDTEAM123;',
      '"CODE_SIGNING\\_ALLOWED" = NO;',
      '"CODE_SIGN_IDENTITY\\[sdk=iphoneos*\\]" = "X";',
      '"CODE_SIGN_\\U0049DENTITY[sdk=iphoneos*]" = "X";',
      '"CODE_SIGN_\\111DENTITY[sdk=iphoneos*]" = "X";',
    ];
    for (const line of lines) {
      expect(() => run([DEBUG([line]), RELEASE(), PKG()]), line).toThrow(/escaped|cannot parse|conditional/);
      expect(() => run([DEBUG([GEN, line]), RELEASE(), PKG()]), `beside ${line}`).toThrow(/escaped|cannot parse|conditional/);
    }
    expect(() => run([DEBUG(), RELEASE(), PKG(['"CODE\\_SIGN_STYLE" = Automatic;'])])).toThrow(/escaped/);
    expect(() => run([DEBUG(), RELEASE(), level(D1, "Debug", [GEN, '"PRODUCT\\_BUNDLE_IDENTIFIER" = "org.x";'])],
      ownership([D1]))).toThrow(/escaped/);
    expect(() => run([DEBUG([], { nameLine: '"na\\me" = Debug;' }), RELEASE(), PKG()])).toThrow(/escaped/);
    expect(() => run([DEBUG([], { before: ['"baseConfigurationReferenc\\e" = EEEEEEEEEEEEEEEEEEEE0001;'] }), RELEASE(), PKG()]))
      .toThrow(/escaped/);
  });
  it("ordinary quoted values, comments, and ordinary escaped keys do not false fail", () => {
    const r = run([DEBUG([GEN, 'OTHER_NOTE = "CODE\\_SIGN_STYLE and \\n live elsewhere";',
      "/* CODE\\_SIGN_IDENTITY[sdk=iphoneos*] in a comment */", '"OTHER\\_SETTING" = 1;']), RELEASE(), PKG()]);
    expect(r.generatedConditionalIdentityCleared).toBe(1);
    expect(r.text).toContain("OTHER_NOTE");
    expect(r.text).toContain('"OTHER\\_SETTING" = 1;');
  });
});

describe("repair11 no bundle is not project level", () => {
  const stray = level(C1, "Debug", [GEN]);
  it("test shaped, SKIP_INSTALL, stray, and three no bundle Debug blocks refuse", () => {
    const test = level(C1, "Debug", ['TEST_HOST = "$(BUILT_PRODUCTS_DIR)/LabelLeaf.app/LabelLeaf";',
      'BUNDLE_LOADER = "$(TEST_HOST)";', GEN]);
    expect(() => run([DEBUG(), RELEASE(), test])).toThrow(/ownership/);
    expect(() => run([DEBUG(), RELEASE(), test, level(D1, "Debug")], ownership([D1]))).toThrow(/conditional/);
    expect(() => run([DEBUG(), RELEASE(), level(C1, "Debug", ["SKIP_INSTALL = YES;", GEN]), level(D1, "Debug")],
      ownership([D1]))).toThrow(/conditional/);
    expect(() => run([DEBUG(), RELEASE(), stray])).toThrow(/ownership/);
    expect(() => run([DEBUG(), RELEASE(), level(D1, "Debug", [GEN]), level(D2, "Debug", [GEN]),
      level(D3, "Debug", [GEN])], ownership([D1]))).toThrow(/conditional/);
    expect(() => run([DEBUG(), RELEASE(), level(D1, "Debug", [GEN]), level(D2, "Debug", [GEN]),
      level(D3, "Debug", [GEN])], ownership([D1, D2, D3]))).toThrow(/more than one Debug/);
  });
  it("missing, duplicate, ambiguous, unparseable, commented, escaped, mismatched ownership refuses", () => {
    const cfgs = [DEBUG(), RELEASE(), level(D1, "Debug", [GEN])];
    const good = ownership([D1]);
    const cases: [string, string][] = [
      ["missing", ""],
      ["commented only", `\n/* ${good.replaceAll("/*", "").replaceAll("*/", "")} */\n`],
      ["second project", good + projObj().replace(PROJ, "FFFFFFFFFFFFFFFFFFFF0002")],
      ["duplicate object", good + listObj(PLIST, [D1])],
      ["ref unanswered", `\n${projObj("111111111111111111110099")}${listObj(PLIST, [D1])}`],
      ["listed missing", ownership([D1, "999999999999999999990001"])],
      ["id twice", ownership([D1, D1])],
      ["id in two lists", ownership([D1], listObj("111111111111111111110009", [D1]))],
      ["target shares project list", good + targetObj("222222222222222222220009", PLIST)],
      ["escaped ref key", good.replace("buildConfigurationList =", "buildConfiguration\\List =")],
      ["escaped isa", good.replace("isa = PBXProject;", "isa = PBX\\Project;")],
      ["escaped list key", good.replace("buildConfigurations = (", "buildConfiguration\\s = (")],
      ["unparseable list line", good.replace(`${D1} /* configuration */,`, `${D1} junk,`)],
      ["empty list", ownership([])],
      ["second ref line", `\n${projObj(PLIST, `\t\t\tbuildConfigurationList = ${PLIST};\n`)}${listObj(PLIST, [D1])}`],
      ["compact project", `\n\t\t${PROJ} = {isa = PBXProject; buildConfigurationList = ${PLIST}; };\n${listObj(PLIST, [D1])}`],
      ["nested ref only", `\n${projObj().replace(`\t\t\tbuildConfigurationList = ${PLIST} /* Build configuration list for PBXProject "LabelLeaf" */;\n`, "").replace("BuildIndependentTargetsInParallel = 1;", `buildConfigurationList = ${PLIST};`)}${listObj(PLIST, [D1])}`],
      ["quoted project", `\n\t\t222222222222222222220009 = {\n\t\t\tisa = PBXShellScriptBuildPhase;\n\t\t\tshellScript = "isa = PBXProject;";\n\t\t};\n${listObj(PLIST, [D1])}`],
    ];
    for (const [name, outside] of cases) {
      expect(() => run(cfgs, outside), name).toThrow(/ownership/);
    }
    // A listed project configuration carrying a bundle, or no explicit name, is a mismatch.
    expect(() => run([DEBUG(), RELEASE(), level(D1, "Debug", [GEN]),
      level(D2, "Release", ['PRODUCT_BUNDLE_IDENTIFIER = "org.x";'])], ownership([D1, D2]))).toThrow(/ownership/);
    expect(() => run([DEBUG(), RELEASE(), level(D1, "Debug", [GEN]),
      level(D2, "Release", [], { nameLine: null })], ownership([D1, D2]))).toThrow(/ownership/);
  });
});

describe("repair11 exact condition and plain value controls", () => {
  it("spaces, split tokens, tabs, nonbreaking space, form feed, and comment forms refuse", () => {
    const lines = [
      '"CODE_SIGN_IDENTITY[ sdk = iphoneos* ]" = "x";',
      '"CODE_SIGN_IDENTITY[sdk = iphoneos*]" = "x";',
      '"CODE_SIGN_IDENTITY[s d k = i p h o n e o s *]" = "x";',
      '"CODE_SIGN_IDENTITY[sdk\t=\tiphoneos*]" = "x";',
      '"CODE_SIGN_IDENTITY[s\tdk=iphoneos*]" = "x";',
      '"CODE_SIGN_IDENTITY[sdk\u00a0=\u00a0iphoneos*]" = "x";',
      '"CODE_SIGN_IDENTITY[sdk\f=\fiphoneos*]" = "x";',
      "CODE_SIGN_IDENTITY[sdk=iphone/*x*/os*] = Developer;",
      "CODE_SIGN_IDENTITY[sdk/*x*/=iphoneos*] = Developer;",
    ];
    for (const line of lines) {
      expect(() => run([DEBUG([line]), RELEASE(), PKG()]), JSON.stringify(line)).toThrow(/conditional/);
      expect(() => run([DEBUG([GEN, line]), RELEASE(), PKG()]), `beside ${JSON.stringify(line)}`).toThrow(/conditional/);
      expect(() => run([DEBUG(), RELEASE(), level(D1, "Debug", [line])], ownership([D1])),
        `level ${JSON.stringify(line)}`).toThrow(/conditional/);
    }
  });
  it("C1 controls, C0, delete, escapes, and dollar syntax in the value refuse", () => {
    for (const ch of ["\u0080", "\u0085", "\u009f", "\u0001", "\u007f"]) {
      const line = `"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone${ch}Developer";`;
      expect(() => run([DEBUG([line]), RELEASE(), PKG()]), JSON.stringify(ch)).toThrow(/conditional/);
    }
    for (const line of ['"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone \\Developer";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "$(inherited)";',
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "$CODE_SIGN_IDENTITY";']) {
      expect(() => run([DEBUG([line]), RELEASE(), PKG()]), line).toThrow(/conditional/);
    }
    expect(run([DEBUG([GEN]), RELEASE(), PKG()]).generatedConditionalIdentityCleared).toBe(1);
  });
});
