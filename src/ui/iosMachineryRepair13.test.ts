import { describe, expect, it, vi } from "vitest";
import { scopeSigning, signingReport } from "../../scripts/ios-signing-scope";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR13. Repair12 failed both blind audits. Every blocker case executed
// there is executed here beside an otherwise plain proof: a rootObject missing, naming a
// target, a group, a list, a configuration, a nonexistent id, or FFFF, quoted, escaped, a
// list, a dictionary, a quoted key, and duplicated, and a non project configuration list
// shared by two native targets, by a native and an aggregate, and on a package list. The
// ownership probes those audits stated beside the blockers are closed and executed too: an
// unowned app configuration, an unreferenced list, a project with no targets, and a target
// absent from the project targets list. When the no bundle allowance is needed the graph is
// closed and no wider: one plain root naming the one PBXProject, each list referenced
// exactly once by the project or one native, aggregate, or legacy target, every configuration
// owned exactly once, the app Debug and Release in one list under one PBXNativeTarget, and
// the plain targets list naming exactly the target objects. MainGroup, phases, file
// references, dependencies, defaultConfigurationName, versions, extra top level keys, and an
// unknown ordinary isa are not proved and are not claimed. The first real build run stays as
// written: GitHub run 49463892395 on December 14, 2026, branch labelleaf-vc4 at
// 7b9541c2aec36732274d71c9345630528273994d, store build number 1, build number 2, upload
// off, failed closed on a Debug conditional CODE_SIGN_IDENTITY, no IPA. Hand made fixtures
// prove no runner, archive, codesign, IPA, simulator, phone, printer, purchase, restore, or
// review.

const APP = "com.gatheringmoss.labelleaf";
const OPTS = { bundleId: APP, profile: "LabelLeaf App Store", team: "TEAM123456" };
const GEN = '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone Developer";';
const id = (c: string, n: number) => c.repeat(20) + String(n).padStart(4, "0");
const A1 = id("A", 1), A2 = id("A", 2), A3 = id("A", 3);
const B1 = id("B", 1), B2 = id("B", 2), C1 = id("C", 1), C2 = id("C", 2);
const D1 = id("D", 1), D2 = id("D", 2), E1 = id("E", 1), E2 = id("E", 2);
const G1 = id("8", 1), G2 = id("8", 2), MISSING = id("0", 9);
const PROJ = id("F", 1);
const PL = id("1", 1), AL = id("1", 2), BL = id("1", 3), TL = id("1", 4);
const GL = id("1", 5), LL = id("1", 6), XL = id("1", 9);
const T1 = id("2", 1), T2 = id("2", 2), T3 = id("2", 3), T4 = id("2", 4), T5 = id("2", 5), T9 = id("2", 9);

interface Cfg { id: string; name: string; inside: string[]; before?: string[] }
const at = (n: number, ls: string[]) => ls.map((l) => "\t".repeat(n) + l);
const block = (c: Cfg) => ["", `\t\t${c.id} /* ${c.name} */ = {`, "\t\t\tisa = XCBuildConfiguration;",
  ...at(3, c.before ?? []), "\t\t\tbuildSettings = {", ...at(4, c.inside), "\t\t\t};",
  `\t\t\tname = ${c.name};`, "\t\t};"].join("\n");
const listObj = (x: string, ids: string[], label = "Build configuration list") =>
  `\t\t${x} /* ${label} */ = {\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n` +
  ids.map((i) => `\t\t\t\t${i} /* configuration */,\n`).join("") +
  `\t\t\t);\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t};\n`;
interface ProjOver { list?: string; targets?: string[]; extra?: string; attributes?: string; targetsText?: string | null }
const projObj = (o: ProjOver = {}) =>
  `\t\t${PROJ} /* Project object */ = {\n\t\t\tisa = PBXProject;\n\t\t\tattributes = {\n` +
  (o.attributes ?? "\t\t\t\tBuildIndependentTargetsInParallel = 1;\n") +
  `\t\t\t\tLastSwiftUpdateCheck = 1600;\n\t\t\t\tLastUpgradeCheck = 1600;\n\t\t\t\tTargetAttributes = {\n` +
  `\t\t\t\t\t${T1} = {\n\t\t\t\t\t\tCreatedOnToolsVersion = 16.0;\n\t\t\t\t\t\tLastSwiftMigration = 1600;\n\t\t\t\t\t};\n\t\t\t\t};\n\t\t\t};\n` +
  `\t\t\tbuildConfigurationList = ${o.list ?? PL} /* Build configuration list for PBXProject "LabelLeaf" */;\n${o.extra ?? ""}` +
  `\t\t\tcompatibilityVersion = "Xcode 14.0";\n\t\t\tdevelopmentRegion = en;\n\t\t\thasScannedForEncodings = 0;\n` +
  `\t\t\tknownRegions = (\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t);\n\t\t\tmainGroup = ${id("3", 1)};\n` +
  `\t\t\tproductRefGroup = ${id("3", 2)} /* Products */;\n\t\t\tprojectDirPath = "";\n\t\t\tprojectRoot = "";\n` +
  (o.targetsText === null ? "" : o.targetsText ??
    `\t\t\ttargets = (\n${(o.targets ?? [T1]).map((x) => `\t\t\t\t${x} /* target */,\n`).join("")}\t\t\t);\n`) +
  `\t\t};\n`;
const targetObj = (x: string, list: string, name = "LabelLeaf", isa = "PBXNativeTarget", extra = "") =>
  `\t\t${x} /* ${name} */ = {\n\t\t\tisa = ${isa};\n` +
  (isa === "PBXLegacyTarget" ? `\t\t\tbuildArgumentsString = "";\n` : "") +
  `\t\t\tbuildConfigurationList = ${list} /* Build configuration list for ${isa} "${name}" */;\n${extra}` +
  (isa === "PBXAggregateTarget"
    ? `\t\t\tbuildPhases = (\n\t\t\t);\n\t\t\tdependencies = (\n\t\t\t);\n\t\t\tname = ${name};\n\t\t\tproductName = ${name};\n`
    : isa === "PBXLegacyTarget"
      ? `\t\t\tbuildPhases = (\n\t\t\t);\n\t\t\tbuildToolPath = /usr/bin/make;\n\t\t\tdependencies = (\n\t\t\t);\n\t\t\tname = ${name};\n\t\t\tpassBuildSettingsInEnvironment = 1;\n\t\t\tproductName = ${name};\n`
      : `\t\t\tbuildPhases = (\n\t\t\t\t${id("4", 1)} /* Sources */,\n\t\t\t\t${id("4", 2)} /* [CP] Check Pods Manifest.lock */,\n\t\t\t);\n` +
        `\t\t\tbuildRules = (\n\t\t\t);\n\t\t\tdependencies = (\n\t\t\t);\n\t\t\tfileSystemSynchronizedGroups = (\n\t\t\t\t${id("3", 5)} /* LabelLeaf */,\n\t\t\t);\n` +
        `\t\t\tname = ${name};\n\t\t\tpackageProductDependencies = (\n\t\t\t\t${id("6", 4)} /* ExpoIap */,\n\t\t\t);\n` +
        `\t\t\tproductName = ${name};\n\t\t\tproductReference = ${id("5", 1)} /* ${name}.app */;\n` +
        `\t\t\tproductType = "com.apple.product-type.application";\n`) +
  `\t\t};\n`;
/** The closed basic graph: project list, app list under its one native target, that target named. */
const ownership = (ids: string[] = [D1], extra = "", targets: string[] = [T1]) =>
  `\n/* Begin PBXProject section */\n${projObj({ targets })}/* End PBXProject section */\n` +
  `/* Begin XCConfigurationList section */\n${listObj(PL, ids)}${listObj(AL, [A1, A2])}${extra}` +
  `/* End XCConfigurationList section */\n${targetObj(T1, AL)}`;
interface TextOver { root?: string; classes?: string; top?: string; inSection?: string }
const project = (configs: Cfg[], outside = "", o: TextOver = {}) =>
  `// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {\n${o.classes ?? ""}\t};\n\tobjectVersion = 54;\n${o.top ?? ""}\tobjects = {\n` +
  `/* Begin XCBuildConfiguration section */${configs.map(block).join("")}${o.inSection ?? ""}\n/* End XCBuildConfiguration section */${outside}\t};\n` +
  (o.root ?? `\trootObject = ${PROJ} /* Project object */;\n`) + `}\n`;
const cfg = (x: string, name: string, inside: string[], before?: string[]): Cfg => ({ id: x, name, inside, before });
const app = (x: string, name: string, e: string[] = []) =>
  cfg(x, name, ["CODE_SIGN_STYLE = Automatic;", ...e, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`]);
const DEBUG = (e: string[] = []) => app(A1, "Debug", e);
const RELEASE = (e: string[] = []) => app(A2, "Release", e);
const level = (x: string, name: string, e: string[] = []) => cfg(x, name, ["ALWAYS_SEARCH_USER_PATHS = NO;", ...e]);
const foreign = (x: string, name: string, bundle: string, e: string[] = []) =>
  cfg(x, name, ["CODE_SIGN_STYLE = Automatic;", ...e, `PRODUCT_BUNDLE_IDENTIFIER = "${bundle}";`]);
const PKG = (x = B2, name = "Release", e: string[] = []) => foreign(x, name, "org.cocoapods.ExpoIap", e);
const basic = () => [DEBUG(), RELEASE(), level(D1, "Debug", [GEN])];
const run = (configs: Cfg[], outside = "", o: TextOver = {}) => scopeSigning(project(configs, outside, o), OPTS);
const count = (t: string, n: string) => t.split(n).length - 1;
const obj = (x: string, lines: string[]) => `\t\t${x} = {\n${lines.map((l) => `\t\t\t${l}\n`).join("")}\t\t};\n`;

const ordinaryObjects = `
/* Begin PBXBuildFile section */
\t\t${id("6", 1)} /* AppDelegate.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${id("6", 2)} /* AppDelegate.swift */; };
\t\t${id("6", 3)} /* ExpoIap in Frameworks */ = {isa = PBXBuildFile; productRef = ${id("6", 4)} /* ExpoIap */; settings = {ATTRIBUTES = (CodeSignOnCopy, RemoveHeadersOnCopy, ); }; };
\t\t${id("6", 5)} /* main.c in Sources */ = {isa = PBXBuildFile; fileRef = ${id("6", 6)}; platformFilter = ios; settings = {COMPILER_FLAGS = "-Wno-unused"; }; };
/* End PBXBuildFile section */
\t\t${id("6", 2)} /* AppDelegate.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = LabelLeaf/AppDelegate.swift; sourceTree = "<group>"; };
\t\t${id("6", 6)} /* main.c */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.c.c; path = main.c; sourceTree = "<group>"; };
\t\t${id("E", 9)} /* Pods-LabelLeaf.debug.xcconfig */ = {isa = PBXFileReference; includeInIndex = 1; lastKnownFileType = text.xcconfig; name = "Pods-LabelLeaf.debug.xcconfig"; path = "Target Support Files/Pods-LabelLeaf/Pods-LabelLeaf.debug.xcconfig"; sourceTree = "<group>"; };
\t\t${id("5", 1)} /* LabelLeaf.app */ = {isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = LabelLeaf.app; sourceTree = BUILT_PRODUCTS_DIR; };
\t\t${id("3", 1)} = {
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\t${id("3", 2)} /* Products */,
\t\t\t\t${id("3", 3)} /* Localizable.strings */,
\t\t\t\t${id("3", 4)} /* Model.xcdatamodeld */,
\t\t\t\t${id("3", 5)} /* LabelLeaf */,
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
\t\t${id("3", 3)} /* Localizable.strings */ = {
\t\t\tisa = PBXVariantGroup;
\t\t\tchildren = (
\t\t\t\t${id("6", 2)} /* en */,
\t\t\t);
\t\t\tname = Localizable.strings;
\t\t\tsourceTree = "<group>";
\t\t};
\t\t${id("3", 4)} /* Model.xcdatamodeld */ = {
\t\t\tisa = XCVersionGroup;
\t\t\tchildren = (
\t\t\t\t${id("6", 6)} /* Model.xcdatamodel */,
\t\t\t);
\t\t\tcurrentVersion = ${id("6", 6)} /* Model.xcdatamodel */;
\t\t\tpath = Model.xcdatamodeld;
\t\t\tsourceTree = "<group>";
\t\t\tversionGroupType = wrapper.xcdatamodel;
\t\t};
\t\t${id("3", 5)} /* LabelLeaf */ = {
\t\t\tisa = PBXFileSystemSynchronizedRootGroup;
\t\t\texceptions = (
\t\t\t\t${id("3", 6)} /* exceptions for "LabelLeaf" folder in "LabelLeaf" target */,
\t\t\t);
\t\t\tpath = LabelLeaf;
\t\t\tsourceTree = "<group>";
\t\t};
\t\t${id("3", 6)} = {
\t\t\tisa = PBXFileSystemSynchronizedBuildFileExceptionSet;
\t\t\tmembershipExceptions = (
\t\t\t\tInfo.plist,
\t\t\t);
\t\t\ttarget = ${T1} /* LabelLeaf */;
\t\t};
\t\t${id("4", 1)} /* Sources */ = {
\t\t\tisa = PBXSourcesBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
\t\t\t\t${id("6", 1)} /* AppDelegate.swift in Sources */,
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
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
\t\t\tshellScript = "echo PBXProject XCConfigurationList rootObject targets CODE_SIGN_IDENTITY buildConfigurationList buildConfigurations {x} (y);\\n";
\t\t};
\t\t${id("4", 3)} /* Frameworks */ = {
\t\t\tisa = PBXFrameworksBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
\t\t\t\t${id("6", 3)} /* ExpoIap in Frameworks */,
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t};
\t\t${id("4", 4)} /* Copy Files */ = {
\t\t\tisa = PBXCopyFilesBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tdstPath = "";
\t\t\tdstSubfolderSpec = 10;
\t\t\tfiles = (
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t};
\t\t${id("4", 5)} = {
\t\t\tisa = PBXBuildRule;
\t\t\tcompilerSpec = com.apple.compilers.proxy.script;
\t\t\tfilePatterns = "*.txt";
\t\t\tfileType = pattern.proxy;
\t\t\tisEditable = 1;
\t\t\toutputFiles = (
\t\t\t\t"$(DERIVED_FILE_DIR)/$(INPUT_FILE_BASE).out",
\t\t\t);
\t\t\trunOncePerArchitecture = 1;
\t\t\tscript = "cp \\"$INPUT_FILE_PATH\\" \\"$SCRIPT_OUTPUT_FILE_0\\"\\n";
\t\t};
\t\t${id("5", 2)} /* Pods_LabelLeaf.framework */ = {
\t\t\tisa = PBXReferenceProxy;
\t\t\tfileType = wrapper.framework;
\t\t\tpath = Pods_LabelLeaf.framework;
\t\t\tremoteRef = ${id("5", 3)} /* Pods_LabelLeaf */;
\t\t\tsourceTree = BUILT_PRODUCTS_DIR;
\t\t};
\t\t${id("5", 3)} /* Pods_LabelLeaf */ = {
\t\t\tisa = PBXContainerItemProxy;
\t\t\tcontainerPortal = ${id("5", 4)} /* Pods.xcodeproj */;
\t\t\tproxyType = 2;
\t\t\tremoteGlobalIDString = ${id("5", 5)};
\t\t\tremoteInfo = Pods_LabelLeaf;
\t\t};
\t\t${id("5", 4)} /* Pods.xcodeproj */ = {isa = PBXFileReference; lastKnownFileType = "wrapper.pb-project"; name = Pods.xcodeproj; path = Pods/Pods.xcodeproj; sourceTree = "<group>"; };
\t\t${id("5", 6)} /* PBXTargetDependency */ = {
\t\t\tisa = PBXTargetDependency;
\t\t\ttargetProxy = ${id("5", 3)} /* Pods_LabelLeaf */;
\t\t};
\t\t${id("7", 1)} /* XCRemoteSwiftPackageReference "expo-iap" */ = {
\t\t\tisa = XCRemoteSwiftPackageReference;
\t\t\trepositoryURL = "https://example.invalid/pkg;a {x}";
\t\t\trequirement = {
\t\t\t\tkind = upToNextMajorVersion;
\t\t\t\tminimumVersion = 1.0.0;
\t\t\t};
\t\t};
\t\t${id("7", 2)} /* XCLocalSwiftPackageReference "Local" */ = {
\t\t\tisa = XCLocalSwiftPackageReference;
\t\t\trelativePath = ../Local;
\t\t};
\t\t${id("6", 4)} /* ExpoIap */ = {
\t\t\tisa = XCSwiftPackageProductDependency;
\t\t\tpackage = ${id("7", 1)} /* XCRemoteSwiftPackageReference "expo-iap" */;
\t\t\tproductName = ExpoIap;
\t\t};
`;

describe("repair13 realistic Expo shape, closed ownership graph", () => {
  it("native, aggregate, legacy, package, test, proxy, synchronized, shell, and Swift package objects read ordinary", () => {
    const outside = ordinaryObjects +
      ownership([D1, D2],
        listObj(BL, [B1, B2]) + listObj(TL, [C1, C2]) + listObj(GL, [E1, E2]) + listObj(LL, [G1, G2]),
        [T1, T2, T3, T4, T5]) +
      targetObj(T2, BL, "ExpoIap") + targetObj(T3, TL, "LabelLeafTests") +
      targetObj(T4, GL, "Everything", "PBXAggregateTarget") +
      targetObj(T5, LL, "Docs", "PBXLegacyTarget");
    const r = run([
      level(D1, "Debug", ["CODE_SIGN_STYLE = Automatic;", GEN, "SDKROOT = iphoneos;",
        'CLANG_CXX_LANGUAGE_STANDARD = "gnu++20";', "IPHONEOS_DEPLOYMENT_TARGET = 15.5;",
        'NOTE = "PBXProject rootObject targets";']),
      level(D2, "Release", [GEN, "VALIDATE_PRODUCT = YES;"]),
      cfg(A1, "Debug", ['"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;',
        "INFOPLIST_FILE = LabelLeaf/Info.plist;", `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`,
        'PRODUCT_NAME = "$(TARGET_NAME)";', "SWIFT_VERSION = 5.0;"],
        [`baseConfigurationReference = ${id("E", 9)} /* Pods-LabelLeaf.debug.xcconfig */;`]),
      RELEASE(['CODE_SIGN_IDENTITY = "Apple Development";', GEN, "PROVISIONING_PROFILE = old;"]),
      PKG(B1, "Debug", ["SKIP_INSTALL = YES;"]),
      PKG(B2, "Release", ["PROVISIONING_PROFILE = old;", "SKIP_INSTALL = YES;", "DEVELOPMENT_TEAM = OLDTEAM123;"]),
      foreign(C1, "Debug", `${APP}.tests`, ['TEST_HOST = "$(BUILT_PRODUCTS_DIR)/LabelLeaf.app/LabelLeaf";',
        'BUNDLE_LOADER = "$(TEST_HOST)";']),
      foreign(C2, "Release", `${APP}.tests`),
      level(E1, "Debug"), level(E2, "Release"), level(G1, "Debug"), level(G2, "Release"),
    ], outside);
    expect(r.generatedConditionalIdentityCleared).toBe(3);
    expect(r.legacyCleared).toBe(2);
    expect(r.baseConfigurationReferences).toBe(1);
    expect(r.signed.map((c) => c.id)).toEqual([A1, A2]);
    expect(count(r.text, 'CODE_SIGN_IDENTITY = "Apple Distribution";')).toBe(2);
    expect(count(r.text, "CODE_SIGN_STYLE = Manual;")).toBe(2);
    expect(r.text).not.toContain("CODE_SIGN_IDENTITY[sdk=");
    expect(r.text).not.toContain("OLDTEAM123");
    expect(r.text).toContain('"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;');
    expect(r.text).toContain("echo PBXProject XCConfigurationList rootObject targets");
    const report = signingReport("project.pbxproj", r, OPTS);
    expect(report).toContain("one plain top level rootObject");
    expect(report).toContain("every configuration list named by exactly one buildConfigurationList");
    expect(report).toContain("are not proved by that graph");
    const again = scopeSigning(r.text, OPTS);
    expect(again.text).toBe(r.text);
    expect(again.generatedConditionalIdentityCleared).toBe(0);
  });
  it("tight spacing, CRLF, a byte order mark, a Beta project configuration, and no proof unneeded read ordinary", () => {
    expect(run(basic(), ownership(), { root: `\trootObject=${PROJ};\n` })
      .generatedConditionalIdentityCleared).toBe(1);
    expect(scopeSigning(project(basic(), ownership()).replaceAll("\n", "\r\n"), OPTS)
      .generatedConditionalIdentityCleared).toBe(1);
    expect(scopeSigning("\uFEFF" + project(basic(), ownership()), OPTS)
      .generatedConditionalIdentityCleared).toBe(1);
    expect(run([DEBUG(), RELEASE(), level(D1, "Debug"), level(D2, "Release", [GEN]), level(id("D", 3), "Beta")],
      ownership([D1, D2, id("D", 3)])).generatedConditionalIdentityCleared).toBe(1);
    // No no bundle conditional, no proof demanded, a missing root and broken ownership and all.
    expect(run([DEBUG([GEN]), RELEASE()], `\n\t\t${PROJ} = {\n\t\t\tisa = PBXProject;\n\t\t};\n`, { root: "" })
      .generatedConditionalIdentityCleared).toBe(1);
    // Stated limits stay ordinary rather than false failing: an unknown ordinary isa, an
    // extra top level key, and a default configuration name this graph does not prove.
    expect(run(basic(), ownership() + obj(id("3", 9), ["isa = PBXFutureGeneratedObject;", "name = Future;"]),
      { top: "\tfutureTopLevelKey = 1;\n" }).generatedConditionalIdentityCleared).toBe(1);
  });
});

describe("repair13 rootObject, every audit case", () => {
  it("missing, mismatched, quoted, escaped, list, dictionary, and duplicate roots refuse", () => {
    const group = ownership() + obj(id("3", 1), ["isa = PBXGroup;", 'sourceTree = "<group>";']);
    const cases: [string, string, TextOver][] = [
      ["no rootObject at all", ownership(), { root: "" }],
      ["root names the native target", ownership(), { root: `\trootObject = ${T1} /* LabelLeaf */;\n` }],
      ["root names a group", group, { root: `\trootObject = ${id("3", 1)};\n` }],
      ["root names the project list", ownership(), { root: `\trootObject = ${PL};\n` }],
      ["root names the app list", ownership(), { root: `\trootObject = ${AL};\n` }],
      ["root names an app configuration", ownership(), { root: `\trootObject = ${A1};\n` }],
      ["root names a project configuration", ownership(), { root: `\trootObject = ${D1};\n` }],
      ["root names a nonexistent plain id", ownership(), { root: `\trootObject = ${MISSING};\n` }],
      ["root is FFFF", ownership(), { root: "\trootObject = FFFF /* Project object */;\n" }],
      ["root id short", ownership(), { root: `\trootObject = ${PROJ.slice(0, 23)};\n` }],
      ["root id long", ownership(), { root: `\trootObject = ${PROJ}F;\n` }],
      ["root id non hex", ownership(), { root: `\trootObject = ${"G".repeat(24)};\n` }],
      ["root id case differs", ownership(), { root: `\trootObject = ${PROJ.toLowerCase()};\n` }],
      ["correct id quoted", ownership(), { root: `\trootObject = "${PROJ}";\n` }],
      ["correct id ordinary escape", ownership(), { root: `\trootObject = "${PROJ.slice(0, 4)}\\${PROJ.slice(4)}";\n` }],
      ["correct id unicode escape", ownership(), { root: `\trootObject = "\\U0046${PROJ.slice(1)}";\n` }],
      ["correct id octal escape", ownership(), { root: `\trootObject = "\\106${PROJ.slice(1)}";\n` }],
      ["correct id unquoted escape", ownership(), { root: `\trootObject = ${PROJ.slice(0, 4)}\\${PROJ.slice(4)};\n` }],
      ["root holds a list", ownership(), { root: `\trootObject = (\n\t\t${PROJ},\n\t);\n` }],
      ["root holds a dictionary", ownership(), { root: `\trootObject = {\n\t\tid = ${PROJ};\n\t};\n` }],
      ["quoted root key only", ownership(), { root: `\t"rootObject" = ${PROJ};\n` }],
      ["escaped root key only", ownership(), { root: `\t"root\\Object" = ${PROJ};\n` }],
      ["unquoted escaped root key", ownership(), { root: `\troot\\Object = ${PROJ};\n` }],
      ["duplicated plain", ownership(), { root: `\trootObject = ${PROJ};\n\trootObject = ${PROJ};\n` }],
      ["duplicated quoted", ownership(), { root: `\trootObject = ${PROJ};\n\t"rootObject" = ${T1};\n` }],
      ["duplicated escaped", ownership(), { root: `\trootObject = ${PROJ};\n\t"root\\Object" = ${T1};\n` }],
      ["conditional beside plain", ownership(), { root: `\trootObject = ${PROJ};\n\t"rootObject[sdk=iphoneos*]" = ${T1};\n` }],
      ["space padded beside plain", ownership(), { root: `\trootObject = ${PROJ};\n\t"rootObject " = ${T1};\n` }],
      ["nested in classes beside plain", ownership(), { classes: `\t\trootObject = ${T1};\n` }],
      ["stray in objects beside plain", `${ownership()}\t\trootObject = ${T1};\n`, {}],
      ["root in the configuration section", ownership(), { inSection: `\n\t\trootObject = ${T1};\n` }],
      ["root with no tab", ownership(), { root: `rootObject = ${PROJ};\n` }],
      ["root space indented", ownership(), { root: `    rootObject = ${PROJ};\n` }],
      ["root two tabs", ownership(), { root: `\t\trootObject = ${PROJ};\n` }],
      ["commented root only", ownership(), { root: `\t/* rootObject = ${PROJ}; */\n` }],
    ];
    for (const [name, outside, over] of cases) {
      expect(() => run(basic(), outside, over), name).toThrow(/ownership/);
    }
  });
});

describe("repair13 no shared list at all", () => {
  it("native plus native, native plus aggregate, a package list, and every other sharing refuse", () => {
    const withPkg = (extraTargets: string[], targets: string[]) =>
      ownership([D1], listObj(BL, [B2]), targets) + extraTargets.join("");
    const cases: [string, Cfg[], string][] = [
      ["two native targets on the app list", basic(),
        ownership([D1], "", [T1, T9]) + targetObj(T9, AL, "Other")],
      ["native and aggregate on the app list", basic(),
        ownership([D1], "", [T1, T9]) + targetObj(T9, AL, "Everything", "PBXAggregateTarget")],
      ["native and legacy on the app list", basic(),
        ownership([D1], "", [T1, T9]) + targetObj(T9, AL, "Docs", "PBXLegacyTarget")],
      ["two native targets on a package list", [...basic(), PKG()],
        withPkg([targetObj(T2, BL, "ExpoIap"), targetObj(T9, BL, "Other")], [T1, T2, T9])],
      ["aggregate and legacy on a package list", [...basic(), PKG()],
        withPkg([targetObj(T2, BL, "Everything", "PBXAggregateTarget"),
          targetObj(T9, BL, "Docs", "PBXLegacyTarget")], [T1, T2, T9])],
      ["a target on the project list", basic(),
        ownership([D1], "", [T1, T9]) + targetObj(T9, PL, "Other")],
      ["an aggregate on the project list", basic(),
        ownership([D1], "", [T1, T9]) + targetObj(T9, PL, "Everything", "PBXAggregateTarget")],
      ["a legacy target on the project list", basic(),
        ownership([D1], "", [T1, T9]) + targetObj(T9, PL, "Docs", "PBXLegacyTarget")],
      ["a sharing target inside the configuration section", basic(), ownership([D1], "", [T1, T9])],
    ];
    for (const [name, configs, outside] of cases) {
      const over = name.includes("inside") ? { inSection: `\n${targetObj(T9, AL, "Other")}` } : {};
      expect(() => run(configs, outside, over), name).toThrow(/ownership/);
    }
    // Each list referenced once still reads, project, app, package, and test alike.
    expect(run([...basic(), PKG(), foreign(C1, "Debug", `${APP}.tests`)],
      ownership([D1], listObj(BL, [B2]) + listObj(TL, [C1]), [T1, T2, T3]) +
      targetObj(T2, BL, "ExpoIap") + targetObj(T3, TL, "LabelLeafTests"))
      .generatedConditionalIdentityCleared).toBe(1);
  });
});

describe("repair13 closed graph, the audit probes and their neighbours", () => {
  it("unowned, unreferenced, split, and wrongly owned configurations refuse", () => {
    const cases: [string, Cfg[], string][] = [
      ["app configurations owned by no list", [...basic(), PKG()],
        `\n${projObj({ targets: [T2] })}${listObj(PL, [D1])}${listObj(BL, [B2])}${targetObj(T2, BL, "ExpoIap")}`],
      ["one app configuration unowned", basic(),
        `\n${projObj({})}${listObj(PL, [D1])}${listObj(AL, [A1])}${targetObj(T1, AL)}`],
      ["an app list referenced by nobody", [...basic(), PKG()],
        `\n${projObj({ targets: [T2] })}${listObj(PL, [D1])}${listObj(AL, [A1, A2])}${listObj(BL, [B2])}${targetObj(T2, BL, "ExpoIap")}`],
      ["an unreferenced extra list owning an orphan configuration", [...basic(), PKG()],
        ownership([D1], listObj(XL, [B2]))],
      ["an orphan package configuration in no list", [...basic(), PKG()], ownership()],
      ["an orphan test configuration in no list", [...basic(), foreign(C1, "Debug", `${APP}.tests`)], ownership()],
      ["a stray no bundle configuration in no list", [...basic(), level(D2, "Release")], ownership()],
      ["the app split across two lists and two targets", basic(),
        `\n${projObj({ targets: [T1, T9] })}${listObj(PL, [D1])}${listObj(AL, [A1])}${listObj(XL, [A2])}` +
        `${targetObj(T1, AL)}${targetObj(T9, XL, "Other")}`],
      ["the app list under an aggregate target", basic(),
        `\n${projObj({})}${listObj(PL, [D1])}${listObj(AL, [A1, A2])}${targetObj(T1, AL, "Everything", "PBXAggregateTarget")}`],
      ["the app list under a legacy target", basic(),
        `\n${projObj({})}${listObj(PL, [D1])}${listObj(AL, [A1, A2])}${targetObj(T1, AL, "Docs", "PBXLegacyTarget")}`],
      ["the app configurations in the project list", [...basic(), PKG()],
        `\n${projObj({ targets: [T2] })}${listObj(PL, [D1, A1, A2])}${listObj(BL, [B2])}${targetObj(T2, BL, "ExpoIap")}`],
      ["a third app configuration in the app list", [...basic(), app(A3, "Release")],
        `\n${projObj({})}${listObj(PL, [D1])}${listObj(AL, [A1, A2, A3])}${targetObj(T1, AL)}`],
      ["a configuration in two referenced lists", [...basic(), PKG()],
        ownership([D1], listObj(BL, [B2, D1]), [T1, T2]) + targetObj(T2, BL, "ExpoIap")],
      ["a target with no configuration list", basic(),
        ownership([D1], "", [T1, T9]) + obj(T9, ["isa = PBXNativeTarget;", "name = Other;"])],
      ["an aggregate with no configuration list", basic(),
        ownership([D1], "", [T1, T9]) + obj(T9, ["isa = PBXAggregateTarget;", "name = Everything;"])],
      ["a compact target with its own list", [...basic(), PKG()],
        ownership([D1], listObj(BL, [B2]), [T1, T2]) +
        `\t\t${T2} = {isa = PBXNativeTarget; buildConfigurationList = ${BL}; };\n`],
      ["a list referenced by a group", [...basic(), PKG()],
        ownership([D1], listObj(BL, [B2])) + obj(id("3", 9), ["isa = PBXGroup;", `buildConfigurationList = ${BL};`])],
      ["a list referenced by a package product dependency", [...basic(), PKG()],
        ownership([D1], listObj(BL, [B2])) +
        obj(id("6", 4), ["isa = XCSwiftPackageProductDependency;", `buildConfigurationList = ${BL};`, "productName = ExpoIap;"])],
    ];
    for (const [name, configs, outside] of cases) {
      expect(() => run(configs, outside), name).toThrow(/ownership/);
    }
  });
  it("no targets, an absent target, and every unplain targets list refuse", () => {
    const graph = (o: ProjOver, extra = "") =>
      `\n${projObj(o)}${listObj(PL, [D1])}${listObj(AL, [A1, A2])}${extra}${targetObj(T1, AL)}`;
    const cases: [string, Cfg[], string][] = [
      ["a project with no targets key", basic(), graph({ targetsText: null })],
      ["an empty targets list", basic(), graph({ targets: [] })],
      ["the app target absent, a package target named", [...basic(), PKG()],
        graph({ targets: [T2] }, listObj(BL, [B2])) + targetObj(T2, BL, "ExpoIap")],
      ["a package target absent from the list", [...basic(), PKG()],
        ownership([D1], listObj(BL, [B2])) + targetObj(T2, BL, "ExpoIap")],
      ["an aggregate absent from the list", [...basic(), level(E1, "Debug")],
        ownership([D1], listObj(GL, [E1])) + targetObj(T4, GL, "Everything", "PBXAggregateTarget")],
      ["a target twice in the list", basic(), graph({ targets: [T1, T1] })],
      ["a nonexistent id in the list", basic(), graph({ targets: [T1, MISSING] })],
      ["a group in the list", basic(), graph({ targets: [T1, id("3", 1)] }) + obj(id("3", 1), ["isa = PBXGroup;"])],
      ["the project in the list", basic(), graph({ targets: [T1, PROJ] })],
      ["a configuration list in the list", basic(), graph({ targets: [T1, AL] })],
      ["a configuration in the list", basic(), graph({ targets: [T1, A1] })],
      ["a package product dependency in the list", basic(),
        graph({ targets: [T1, id("6", 4)] }) + obj(id("6", 4), ["isa = XCSwiftPackageProductDependency;", "productName = ExpoIap;"])],
      ["a target dependency in the list", basic(),
        graph({ targets: [T1, id("5", 6)] }) + obj(id("5", 6), ["isa = PBXTargetDependency;"])],
      ["a quoted listed id", basic(), graph({ targetsText: `\t\t\ttargets = (\n\t\t\t\t"${T1}",\n\t\t\t);\n` })],
      ["an escaped listed id", basic(),
        graph({ targetsText: `\t\t\ttargets = (\n\t\t\t\t"${T1.slice(0, 4)}\\${T1.slice(4)}",\n\t\t\t);\n` })],
      ["a short listed id", basic(), graph({ targetsText: "\t\t\ttargets = (\n\t\t\t\tFFFF,\n\t\t\t);\n" })],
      ["listed ids on one line", [...basic(), PKG()],
        graph({ targetsText: `\t\t\ttargets = (\n\t\t\t\t${T1}, ${T2},\n\t\t\t);\n` }, listObj(BL, [B2])) +
        targetObj(T2, BL, "ExpoIap")],
      ["a compact targets list", basic(), graph({ targetsText: `\t\t\ttargets = (${T1}, );\n` })],
      ["a targets string", basic(), graph({ targetsText: `\t\t\ttargets = ${T1};\n` })],
      ["a targets dictionary", basic(), graph({ targetsText: `\t\t\ttargets = {\n\t\t\t\tapp = ${T1};\n\t\t\t};\n` })],
      ["a quoted targets key", basic(),
        graph({ targetsText: `\t\t\t"targets" = (\n\t\t\t\t${T1},\n\t\t\t);\n` })],
      ["an escaped targets key", basic(),
        graph({ targetsText: `\t\t\t"targ\\ets" = (\n\t\t\t\t${T1},\n\t\t\t);\n` })],
      ["a duplicated targets key", basic(),
        graph({ extra: `\t\t\ttargets = (\n\t\t\t\t${T1},\n\t\t\t);\n` })],
      ["a conditional targets key beside the plain one", basic(),
        graph({ extra: `\t\t\t"targets[sdk=iphoneos*]" = (\n\t\t\t\t${T9},\n\t\t\t);\n` })],
      ["targets nested in attributes beside the plain one", basic(),
        graph({ attributes: `\t\t\t\ttargets = (\n\t\t\t\t\t${T9},\n\t\t\t\t);\n` })],
      ["targets on a group beside the plain one", basic(),
        ownership() + obj(id("3", 9), ["isa = PBXGroup;", "targets = (", `\t${T9},`, ");"])],
      ["targets on a target beside the plain one", basic(),
        `\n${projObj({})}${listObj(PL, [D1])}${listObj(AL, [A1, A2])}` +
        targetObj(T1, AL, "LabelLeaf", "PBXNativeTarget", `\t\t\ttargets = (\n\t\t\t\t${T9},\n\t\t\t);\n`)],
      ["a stray targets key in objects", basic(), `${ownership()}\t\ttargets = (\n\t\t\t${T9},\n\t\t);\n`],
      ["space indented targets", basic(),
        graph({ targetsText: `            targets = (\n\t\t\t\t${T1},\n\t\t\t);\n` })],
    ];
    for (const [name, configs, outside] of cases) {
      expect(() => run(configs, outside), name).toThrow(/ownership/);
    }
  });
  it("the stated safe direction limits refuse, never silently pass", () => {
    // A shell script value naming the configuration class outside its one section, and
    // spaced old style plist data: both named in the script, the report, and the readiness
    // document as parser shape, not as ordinary values this proof claims to read.
    expect(() => run(basic(), ownership() + obj(id("4", 9),
      ["isa = PBXShellScriptBuildPhase;", 'shellScript = "echo XCBuildConfiguration;\\n";'])))
      .toThrow(/outside the one/);
    expect(() => run(basic(), ownership() + obj(id("3", 9), ["isa = PBXGroup;", "note = <abcd 1234>;"])))
      .toThrow(/ownership/);
  });
});
