import { describe, expect, it, vi } from "vitest";
import { scopeSigning, signingReport } from "../../scripts/ios-signing-scope";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR12. Repair11 failed both blind audits, and every ownership hole
// executed there is executed here beside an otherwise plain proof: quoted and escaped
// ownership keys and quoted isa values, a target sharing the project list in ordinary,
// unicode, and octal escape spellings, compact one line and space indented targets, a second
// PBXProject quoted, escaped, or compact, an extra XCConfigurationList with a quoted isa, a
// nested quoted buildConfigurationList in attributes, complete target, project, and list
// objects inside the XCBuildConfiguration section, a proved configuration id reused as a list
// or project id, a list or project id reused by a compact or quoted header, duplicate project
// reference and duplicate list contents, and stray ownership keys in the objects dictionary.
// When the no bundle allowance is needed the whole file is parsed as an old style plist and
// every object accounted for, with ordinary quoted values, comments, shell script text, and
// compact build files ordinary through key and isa context. The first real build run stays as
// written: GitHub run 49463892395 on December 14, 2026, branch labelleaf-vc4 at
// 7b9541c2aec36732274d71c9345630528273994d, store build number 1, build number 2, upload
// off, failed closed on a Debug conditional CODE_SIGN_IDENTITY, no IPA. Hand made fixtures
// prove no runner, archive, codesign, IPA, simulator, phone, printer, purchase, restore, or
// review.

const APP = "com.gatheringmoss.labelleaf";
const OPTS = { bundleId: APP, profile: "LabelLeaf App Store", team: "TEAM123456" };
const GEN = '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone Developer";';
const id = (c: string, n: number) => c.repeat(20) + String(n).padStart(4, "0");
const A1 = id("A", 1), A2 = id("A", 2), B2 = id("B", 2), C1 = id("C", 1);
const D1 = id("D", 1), D2 = id("D", 2), D3 = id("D", 3);
const PROJ = id("F", 1), PL = id("1", 1), AL = id("1", 2), BL = id("1", 3), TL = id("1", 4), XL = id("1", 9);

interface Cfg { id: string; name: string; inside: string[]; before?: string[]; nameLine?: string | null }
const at = (n: number, ls: string[]) => ls.map((l) => "\t".repeat(n) + l);
const block = (c: Cfg) => ["", `\t\t${c.id} /* ${c.name} */ = {`, "\t\t\tisa = XCBuildConfiguration;",
  ...at(3, c.before ?? []), "\t\t\tbuildSettings = {", ...at(4, c.inside), "\t\t\t};",
  ...(c.nameLine === null ? [] : [`\t\t\t${c.nameLine ?? `name = ${c.name};`}`]), "\t\t};"].join("\n");
const listObj = (x: string, ids: string[], label = "Build configuration list", extra = "") =>
  `\t\t${x} /* ${label} */ = {\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n` +
  ids.map((i) => `\t\t\t\t${i} /* configuration */,\n`).join("") +
  `\t\t\t);\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n${extra}\t\t};\n`;
const projObj = (list = PL, pid = PROJ, extra = "", attributes = "\t\t\t\tBuildIndependentTargetsInParallel = 1;\n", targets: string[] = [id("2", 1)]) =>
  `\t\t${pid} /* Project object */ = {\n\t\t\tisa = PBXProject;\n\t\t\tattributes = {\n${attributes}` +
  `\t\t\t\tLastSwiftUpdateCheck = 1600;\n\t\t\t\tLastUpgradeCheck = 1600;\n\t\t\t\tTargetAttributes = {\n` +
  `\t\t\t\t\t${id("2", 1)} = {\n\t\t\t\t\t\tCreatedOnToolsVersion = 16.0;\n\t\t\t\t\t\tLastSwiftMigration = 1600;\n\t\t\t\t\t};\n\t\t\t\t};\n\t\t\t};\n` +
  `\t\t\tbuildConfigurationList = ${list} /* Build configuration list for PBXProject "LabelLeaf" */;\n${extra}` +
  `\t\t\tcompatibilityVersion = "Xcode 14.0";\n\t\t\tdevelopmentRegion = en;\n\t\t\thasScannedForEncodings = 0;\n` +
  `\t\t\tknownRegions = (\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t);\n\t\t\tmainGroup = ${id("3", 1)};\n` +
  `\t\t\tproductRefGroup = ${id("3", 2)} /* Products */;\n\t\t\tprojectDirPath = "";\n\t\t\tprojectRoot = "";\n` +
  `\t\t\ttargets = (\n${targets.map((x) => `\t\t\t\t${x} /* target */,\n`).join("")}\t\t\t);\n\t\t};\n`;
const targetObj = (x: string, list: string, name = "LabelLeaf", extra = "") =>
  `\t\t${x} /* ${name} */ = {\n\t\t\tisa = PBXNativeTarget;\n` +
  `\t\t\tbuildConfigurationList = ${list} /* Build configuration list for PBXNativeTarget "${name}" */;\n${extra}` +
  `\t\t\tbuildPhases = (\n\t\t\t\t${id("4", 1)} /* Sources */,\n\t\t\t\t${id("4", 2)} /* [CP] Check Pods Manifest.lock */,\n\t\t\t);\n` +
  `\t\t\tbuildRules = (\n\t\t\t);\n\t\t\tdependencies = (\n\t\t\t);\n\t\t\tname = ${name};\n\t\t\tproductName = ${name};\n` +
  `\t\t\tproductReference = ${id("5", 1)} /* ${name}.app */;\n\t\t\tproductType = "com.apple.product-type.application";\n\t\t};\n`;
// Repair13: a good fixture graph is closed. The plain rootObject in the project text names
// this PBXProject, its targets list names exactly the targets a case builds, and ownership
// carries the app list under its one native target beside the project list, so a refusal
// case below stands beside an otherwise plain proof and not beside a broken one.
const ownership = (ids: string[], extra = "", targets: string[] = [id("2", 1)]) =>
  `\n/* Begin PBXProject section */\n${projObj(PL, PROJ, "", undefined, targets)}/* End PBXProject section */\n/* Begin XCConfigurationList section */\n${listObj(PL, ids, 'Build configuration list for PBXProject "LabelLeaf"')}${listObj(AL, [A1, A2])}${extra}/* End XCConfigurationList section */\n${targetObj(id("2", 1), AL)}`;
const project = (configs: Cfg[], outside = "", inSection = "") =>
  `// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {\n\t};\n\tobjectVersion = 54;\n\tobjects = {\n/* Begin XCBuildConfiguration section */${configs.map(block).join("")}${inSection}\n/* End XCBuildConfiguration section */${outside}\t};\n\trootObject = ${PROJ} /* Project object */;\n}\n`;
const app = (x: string, name: string, extra: string[] = [], over: Partial<Cfg> = {}): Cfg => ({
  id: x, name, inside: ["CODE_SIGN_STYLE = Automatic;", ...extra, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`], ...over });
const DEBUG = (e: string[] = [], o: Partial<Cfg> = {}) => app(A1, "Debug", e, o);
const RELEASE = (e: string[] = [], o: Partial<Cfg> = {}) => app(A2, "Release", e, o);
const PKG = (e: string[] = []): Cfg => ({ id: B2, name: "Release",
  inside: ["CODE_SIGN_STYLE = Automatic;", ...e, 'PRODUCT_BUNDLE_IDENTIFIER = "org.cocoapods.ExpoIap";'] });
const level = (x: string, name: string, e: string[] = [], o: Partial<Cfg> = {}): Cfg => ({
  id: x, name, inside: ["ALWAYS_SEARCH_USER_PATHS = NO;", ...e], ...o });
const run = (configs: Cfg[], outside = "", inSection = "") => scopeSigning(project(configs, outside, inSection), OPTS);
const count = (t: string, n: string) => t.split(n).length - 1;

const ordinaryObjects = `
/* Begin PBXBuildFile section */
\t\t${id("6", 1)} /* AppDelegate.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${id("6", 2)} /* AppDelegate.swift */; };
\t\t${id("6", 3)} /* ExpoIap in Frameworks */ = {isa = PBXBuildFile; productRef = ${id("6", 4)} /* ExpoIap */; settings = {ATTRIBUTES = (CodeSignOnCopy, RemoveHeadersOnCopy, ); }; };
/* End PBXBuildFile section */
/* Begin PBXFileReference section */
\t\t${id("6", 2)} /* AppDelegate.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = LabelLeaf/AppDelegate.swift; sourceTree = "<group>"; };
\t\t${id("E", 1)} /* Pods-LabelLeaf.debug.xcconfig */ = {isa = PBXFileReference; includeInIndex = 1; lastKnownFileType = text.xcconfig; name = "Pods-LabelLeaf.debug.xcconfig"; path = "Target Support Files/Pods-LabelLeaf/Pods-LabelLeaf.debug.xcconfig"; sourceTree = "<group>"; };
\t\t${id("5", 1)} /* LabelLeaf.app */ = {isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = LabelLeaf.app; sourceTree = BUILT_PRODUCTS_DIR; };
/* End PBXFileReference section */
\t\t${id("3", 1)} = {
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\t${id("3", 2)} /* Products */,
\t\t\t\t${id("6", 2)} /* AppDelegate.swift */,
\t\t\t);
\t\t\tsourceTree = "<group>";
\t\t};
\t\t${id("3", 2)} /* Products */ = {
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\t${id("5", 1)} /* LabelLeaf.app */,
\t\t\t);
\t\t\tname = Products;
\t\t\tsourceTree = "<group>";
\t\t};
\t\t${id("4", 2)} /* [CP] Check Pods Manifest.lock */ = {
\t\t\tisa = PBXShellScriptBuildPhase;
\t\t\talwaysOutOfDate = 1;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
\t\t\t);
\t\t\tinputFileListPaths = (
\t\t\t\t"$(PODS_ROOT)/Target Support Files/Pods-LabelLeaf/Pods-LabelLeaf-frameworks.sh",
\t\t\t);
\t\t\tname = "[CP] Check Pods Manifest.lock";
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t\tshellPath = /bin/sh;
\t\t\tshellScript = "echo PBXProject XCConfigurationList CODE_SIGN_IDENTITY buildConfigurationList buildConfigurations;\\n";
\t\t};
\t\t${id("7", 1)} /* XCRemoteSwiftPackageReference "expo-iap" */ = {
\t\t\tisa = XCRemoteSwiftPackageReference;
\t\t\trepositoryURL = "https://example.invalid/pkg;a {x}";
\t\t\trequirement = {
\t\t\t\tkind = upToNextMajorVersion;
\t\t\t\tminimumVersion = 1.0.0;
\t\t\t};
\t\t};
\t\t${id("6", 4)} /* ExpoIap */ = {
\t\t\tisa = XCSwiftPackageProductDependency;
\t\t\tpackage = ${id("7", 1)} /* XCRemoteSwiftPackageReference "expo-iap" */;
\t\t\tproductName = ExpoIap;
\t\t};
`;

describe("repair12 realistic Expo shape, whole file accounted for", () => {
  it("attributes, lists, targets, compact files, scripts, packages, test and package blocks read ordinary", () => {
    const outside = ordinaryObjects +
      ownership([D1, D2], listObj(BL, [B2]) + listObj(TL, [C1]), [id("2", 1), id("2", 2), id("2", 3)]) +
      targetObj(id("2", 2), BL, "ExpoIap") + targetObj(id("2", 3), TL, "LabelLeafTests");
    const r = run([
      level(D1, "Debug", ["CODE_SIGN_STYLE = Automatic;", GEN, "SDKROOT = iphoneos;",
        'CLANG_CXX_LANGUAGE_STANDARD = "gnu++20";', "GCC_C_LANGUAGE_STANDARD = gnu17;",
        "IPHONEOS_DEPLOYMENT_TARGET = 15.5;", 'NOTE = "PBXProject";']),
      level(D2, "Release", [GEN, "VALIDATE_PRODUCT = YES;"]),
      DEBUG(['"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;', "LIBRARY_SEARCH_PATHS = (",
        '"$(inherited)",', '"$(PODS_ROOT)/../build/Release-iphoneos",', ");",
        "INFOPLIST_FILE = LabelLeaf/Info.plist;", 'LD_RUNPATH_SEARCH_PATHS = "$(inherited) @executable_path/Frameworks";',
        'OTHER_LDFLAGS = "-ObjC -lc++";', 'PRODUCT_NAME = "$(TARGET_NAME)";', "SWIFT_VERSION = 5.0;",
        'NOTE = "see https://example.invalid/a;b {x} /* not comment */ buildConfigurations";',
        "/* CODE_SIGN_STYLE = Automatic; PBXProject in a comment */"],
        { before: [`baseConfigurationReference = ${id("E", 1)} /* Pods-LabelLeaf.debug.xcconfig */;`] }),
      RELEASE(['CODE_SIGN_IDENTITY = "Apple Development";', GEN, "PROVISIONING_PROFILE = old;"],
        { before: [`baseConfigurationReference = ${id("E", 1)} /* Pods-LabelLeaf.release.xcconfig */;`] }),
      PKG(["PROVISIONING_PROFILE = old;", "SKIP_INSTALL = YES;", "DEVELOPMENT_TEAM = OLDTEAM123;"]),
      { id: C1, name: "Debug", inside: ['TEST_HOST = "$(BUILT_PRODUCTS_DIR)/LabelLeaf.app/LabelLeaf";',
        'BUNDLE_LOADER = "$(TEST_HOST)";', 'PRODUCT_BUNDLE_IDENTIFIER = "com.gatheringmoss.labelleaf.tests";'] },
    ], outside);
    expect(r.generatedConditionalIdentityCleared).toBe(3);
    expect(r.legacyCleared).toBe(2);
    expect(r.baseConfigurationReferences).toBe(2);
    expect(r.signed.map((c) => c.id)).toEqual([A1, A2]);
    expect(count(r.text, 'CODE_SIGN_IDENTITY = "Apple Distribution";')).toBe(2);
    expect(count(r.text, "CODE_SIGN_STYLE = Manual;")).toBe(2);
    expect(r.text).not.toContain("CODE_SIGN_IDENTITY[sdk=");
    expect(r.text).not.toContain("OLDTEAM123");
    expect(r.text).toContain('"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;');
    expect(r.text).toContain("echo PBXProject XCConfigurationList");
    const report = signingReport("project.pbxproj", r, OPTS);
    expect(report).toContain("whole file, parsed as an old style plist");
    expect(report).toContain("3 removed");
    const again = scopeSigning(r.text, OPTS);
    expect(again.text).toBe(r.text);
    expect(again.generatedConditionalIdentityCleared).toBe(0);
  });
  it("tight isa, Beta listed, lowercase hex, CRLF, ownership first, and no proof unneeded read ordinary", () => {
    const cfgs = [DEBUG(), RELEASE(), level(D1, "Debug", [GEN])];
    expect(run(cfgs, ownership([D1]).replace("isa = PBXProject;", "isa=PBXProject;")
      .replace("isa = XCConfigurationList;", "isa=XCConfigurationList;")).generatedConditionalIdentityCleared).toBe(1);
    expect(run([DEBUG(), RELEASE(), level(D1, "Debug"), level(D2, "Release", [GEN]), level(D3, "Beta")],
      ownership([D1, D2, D3])).generatedConditionalIdentityCleared).toBe(1);
    const lower = "b2b2b2b2b2b2b2b2b2b20001";
    expect(run([DEBUG(), RELEASE(), level(lower, "Debug", [GEN])], ownership([lower]))
      .generatedConditionalIdentityCleared).toBe(1);
    expect(scopeSigning(project(cfgs, ownership([D1])).replaceAll("\n", "\r\n"), OPTS)
      .generatedConditionalIdentityCleared).toBe(1);
    // Ownership before the configuration section, as a real file may order its sections.
    const text = project(cfgs, ownership([D1]));
    const begin = text.indexOf("/* Begin XCBuildConfiguration section */");
    const own = ownership([D1]);
    const first = text.slice(0, begin) + own + text.slice(begin).replace(own, "");
    expect(scopeSigning(first, OPTS).generatedConditionalIdentityCleared).toBe(1);
    expect(run(cfgs, ownership([D1]).replace("defaultConfigurationName = Release;", "defaultConfigurationName = Debug;"))
      .generatedConditionalIdentityCleared).toBe(1);
    // No no bundle conditional, no proof demanded, broken ownership and all.
    expect(run([DEBUG([GEN]), RELEASE()], `\n\t\t${PROJ} = {\n\t\t\tisa = PBXProject;\n\t\t};\n`)
      .generatedConditionalIdentityCleared).toBe(1);
    expect(run([DEBUG(), RELEASE(), level(D1, "Debug", [GEN, "CODE_SIGNING_ALLOWED = NO;"])], ownership([D1])).text)
      .toContain("CODE_SIGNING_ALLOWED = NO;");
  });
});

describe("repair12 quoted, escaped, compact, and space indented ownership beside a plain proof", () => {
  const cfgs = () => [DEBUG(), RELEASE(), level(D1, "Debug", [GEN])];
  const good = ownership([D1]);
  const target = (extra: string) => targetObj(id("2", 9), AL, "Other", extra);
  const obj = (x: string, lines: string[]) => `\t\t${x} = {\n${lines.map((l) => `\t\t\t${l}\n`).join("")}\t\t};\n`;
  it("every audit spelling refuses", () => {
    const cases: [string, string][] = [
      // A target sharing the project list through a quoted key, alone and beside its own plain line.
      ["quoted sharing", good + obj(id("2", 9), ["isa = PBXNativeTarget;", `"buildConfigurationList" = ${PL};`])],
      ["plain own plus quoted project", good + target(`\t\t\t"buildConfigurationList" = ${PL};\n`)],
      ["quoted ordinary escape", good + target(`\t\t\t"buildConfiguration\\List" = ${PL};\n`)],
      ["quoted unicode escape", good + obj(id("2", 9), ["isa = PBXNativeTarget;", `"buildConfiguration\\U004Cist" = ${PL};`])],
      ["quoted octal escape", good + obj(id("2", 9), ["isa = PBXNativeTarget;", `"buildConfiguration\\114ist" = ${PL};`])],
      ["unquoted escape", good + obj(id("2", 9), ["isa = PBXNativeTarget;", `buildConfiguration\\List = ${PL};`])],
      ["quoted reference value", good + obj(id("2", 9), ["isa = PBXNativeTarget;", `buildConfigurationList = "${PL}";`])],
      ["compact one line target", good + `\t\t${id("2", 9)} /* Other */ = {isa = PBXNativeTarget; buildConfigurationList = ${PL}; };\n`],
      ["space indented target", good + `        ${id("2", 9)} = {\n            isa = PBXNativeTarget;\n            buildConfigurationList = ${PL};\n        };\n`],
      // A second project and an extra list in every invisible spelling the audits executed.
      ["second project quoted isa value", good + obj(id("F", 2), ['isa = "PBXProject";', `buildConfigurationList = ${PL};`])],
      ["second project quoted ordinary escape", good + obj(id("F", 2), ['isa = "PBX\\Project";'])],
      ["second project octal escape", good + obj(id("F", 2), ['isa = "PBXProj\\145ct";'])],
      ["second project unicode escape", good + obj(id("F", 2), ['isa = "PBXProj\\U0065ct";'])],
      ["second project quoted isa key", good + obj(id("F", 2), ['"isa" = "PBXProject";'])],
      ["second project compact quoted isa", good + `\t\t${id("F", 2)} = {isa = "PBXProject"; buildConfigurationList = ${PL}; };\n`],
      ["second project compact plain", good + `\t\t${id("F", 2)} = {isa = PBXProject; buildConfigurationList = ${PL}; };\n`],
      ["extra list quoted isa", good + obj(XL, ['isa = "XCConfigurationList";'])],
      ["extra list quoted isa key", good + obj(XL, ['"isa" = XCConfigurationList;'])],
      ["incomplete quoted project isa only", good + obj(id("F", 2), ['isa = "PBXProject";'])],
      ["incomplete quoted list isa only", good + obj(XL, ['isa = "XCConfigurationList";'])],
      ["quoted generic isa", good + obj(id("3", 9), ['isa = "PBXGroup";'])],
      ["object with no isa", good + obj(id("3", 9), ["name = Stray;"])],
      // Duplicate reference, duplicate contents, and ownership keys where none may stand.
      ["project plain plus quoted other list", `\n${projObj(PL, PROJ, `\t\t\t"buildConfigurationList" = ${AL};\n`)}${listObj(PL, [D1])}${listObj(AL, [A1, A2])}`],
      ["project plain plus plain again", `\n${projObj(PL, PROJ, `\t\t\tbuildConfigurationList = ${PL};\n`)}${listObj(PL, [D1])}`],
      ["list plain plus quoted contents", ownership([D1]).replace(
        "\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t};\n/* End",
        `\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t\t"buildConfigurations" = (\n\t\t\t\t${A1},\n\t\t\t);\n\t\t};\n/* End`)],
      ["target quoted buildConfigurations", good + target(`\t\t\t"buildConfigurations" = (\n\t\t\t\t${D1},\n\t\t\t);\n`)],
      ["target plain buildConfigurations", good + target(`\t\t\tbuildConfigurations = (\n\t\t\t\t${D1},\n\t\t\t);\n`)],
      ["nested quoted in attributes", `\n${projObj(PL, PROJ, "", `\t\t\t\t"buildConfigurationList" = ${AL};\n`)}${listObj(PL, [D1])}${listObj(AL, [A1, A2])}`],
      ["nested plain in attributes", `\n${projObj(PL, PROJ, "", `\t\t\t\tbuildConfigurationList = ${AL};\n`)}${listObj(PL, [D1])}${listObj(AL, [A1, A2])}`],
      ["nested isa in attributes", `\n${projObj(PL, PROJ, "", "\t\t\t\tisa = PBXProject;\n")}${listObj(PL, [D1])}`],
      ["stray reference in objects", `${good}\t\tbuildConfigurationList = ${PL};\n`],
      ["stray contents in objects", `${good}\t\tbuildConfigurations = (\n\t\t\t${D1},\n\t\t);\n`],
      ["quoted listed id", ownership([D1]).replace(`${D1} /* configuration */,`, `"${D1}",`)],
      ["compact list contents", `\n${projObj()}\t\t${PL} = {\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (${D1}, );\n\t\t};\n`],
      ["conditional reference key", good + obj(id("2", 9), ["isa = PBXNativeTarget;", `"buildConfigurationList[sdk=iphoneos*]" = ${PL};`])],
      ["conditional isa key", good + obj(id("F", 2), ['"isa[sdk=iphoneos*]" = PBXProject;'])],
      ["conditional contents key", good + obj(XL, ["isa = PBXGroup;", `"buildConfigurations[sdk=iphoneos*]" = (${D1});`])],
      ["trailing text", `${good}\t\t${id("3", 9)} = {isa = PBXGroup; }; junk\n`],
    ];
    for (const [name, outside] of cases) {
      expect(() => run(cfgs(), outside), name).toThrow(/ownership/);
    }
  });
  it("quoted and compact ownership as the only proof still refuses", () => {
    const cases: [string, string][] = [
      ["compact project only", `\n\t\t${PROJ} = {isa = PBXProject; buildConfigurationList = ${PL}; };\n${listObj(PL, [D1])}`],
      ["quoted isa project only", ownership([D1]).replace("isa = PBXProject;", 'isa = "PBXProject";')],
      ["quoted reference key only", ownership([D1]).replace("buildConfigurationList =", '"buildConfigurationList" =')],
      ["quoted list key only", ownership([D1]).replace("buildConfigurations = (", '"buildConfigurations" = (')],
      ["space indented project only", ownership([D1]).replaceAll("\t\t", "        ")],
    ];
    for (const [name, outside] of cases) {
      expect(() => run(cfgs(), outside), name).toThrow(/ownership/);
    }
  });
});

describe("repair12 objects inside the configuration section and duplicate ids", () => {
  const cfgs = () => [DEBUG(), RELEASE(), level(D1, "Debug", [GEN])];
  const good = ownership([D1]);
  it("a complete target, project, or list inside the section is a real object", () => {
    const inSection: [string, string][] = [
      ["target sharing project list", `\n${targetObj(id("2", 9), PL)}`],
      ["second full project", `\n${projObj(PL, id("F", 2))}`],
      ["extra list owning the proved configuration", `\n${listObj(XL, [D1])}`],
      ["compact target sharing", `\n\t\t${id("2", 9)} = {isa = PBXNativeTarget; buildConfigurationList = ${PL}; };\n`],
      ["quoted isa project", `\n\t\t${id("F", 2)} = {\n\t\t\tisa = "PBXProject";\n\t\t};\n`],
      ["stray ownership key", `\n\t\tbuildConfigurationList = ${PL};\n`],
    ];
    for (const [name, inside] of inSection) {
      expect(() => run(cfgs(), good, inside), name).toThrow(/ownership/);
    }
    // An ordinary compact build file inside the section is placed, not invisible and not a
    // false fail, because sections are only comments.
    expect(run(cfgs(), good, `\n\t\t${id("6", 1)} /* AppDelegate.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${id("6", 2)}; };\n`)
      .generatedConditionalIdentityCleared).toBe(1);
  });
  it("every duplicate id the audits executed refuses", () => {
    const cases: [string, string][] = [
      ["proved configuration id as list id", `\n${projObj(D1)}${listObj(D1, [D1])}`],
      ["proved configuration id as project id", `\n${projObj(PL, D1)}${listObj(PL, [D1])}`],
      ["app configuration id as group", `${good}\t\t${A1} = {isa = PBXGroup; };\n`],
      ["compact group reusing list id", `${good}\t\t${PL} = {isa = PBXGroup; };\n`],
      ["compact group reusing project id", `${good}\t\t${PROJ} = {isa = PBXGroup; };\n`],
      ["quoted header reusing list id", `${good}\t\t"${PL}" = {\n\t\t\tisa = PBXGroup;\n\t\t};\n`],
      ["quoted header unique", `${good}\t\t"${id("3", 9)}" = {\n\t\t\tisa = PBXGroup;\n\t\t};\n`],
      ["escaped header", `${good}\t\t"${id("3", 9).slice(0, 4)}\\${id("3", 9).slice(4)}" = {\n\t\t\tisa = PBXGroup;\n\t\t};\n`],
      ["duplicate list object", good + listObj(PL, [D1])],
      ["duplicate generic object", `${good}\t\t${id("3", 9)} = {isa = PBXGroup; };\n\t\t${id("3", 9)} = {isa = PBXGroup; };\n`],
      ["non 24 hex object", `${good}\t\tABCD = {isa = PBXGroup; };\n`],
      ["id in two lists", ownership([D1], listObj(XL, [D1]))],
      ["id twice in one list", ownership([D1, D1])],
      ["target plainly sharing project list", good + targetObj(id("2", 9), PL)],
      ["reference unanswered", `\n${projObj(XL)}${listObj(PL, [D1])}`],
      ["reference to a group", `\n${projObj(id("3", 9))}${listObj(PL, [D1])}\t\t${id("3", 9)} = {isa = PBXGroup; };\n`],
    ];
    for (const [name, outside] of cases) {
      expect(() => run(cfgs(), outside), name).toThrow(/ownership/);
    }
  });
});
