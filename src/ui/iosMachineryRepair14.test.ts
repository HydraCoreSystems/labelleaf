import { describe, expect, it, vi } from "vitest";
import { scopeSigning, signingReport } from "../../scripts/ios-signing-scope";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR14. Repair13 failed both blind audits. Audit B executed the name
// hole: only project list names were checked, and raw, so a list could hold two Debug or two
// Release configurations, an app configuration could be named by its header comment alone,
// and an escaped name value could duplicate Debug in the project list itself. Audit A
// executed the claim width hole: the words said space indented ownership fails closed while
// list items and list closings in spaces, no indentation, or a nonbreaking space were
// accepted. Repair14 proves explicit unique names in every list in a proof run, and states
// indentation instead of false failing unambiguous whitespace. Repair15 corrects that
// claim where repair14 audit B measured it: the buildSettings closing restriction is now
// enumerated with every other restricted line, and section position alone refuses no plain
// entry the whole plist places. The repair15 test file carries the current exact words and
// shapes. Every audit case here is executed beside an otherwise plain proof.
// The first real build run stays as written: GitHub run 49463892395 on December 14, 2026,
// branch labelleaf-vc4 at 7b9541c2aec36732274d71c9345630528273994d, store build number 1,
// build number 2, upload off, failed closed on a Debug conditional CODE_SIGN_IDENTITY, no
// IPA. Hand made fixtures prove no runner, archive, codesign, IPA, simulator, phone,
// printer, purchase, restore, or review.

const APP = "com.gatheringmoss.labelleaf";
const OPTS = { bundleId: APP, profile: "LabelLeaf App Store", team: "TEAM123456" };
const GEN = '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone Developer";';
const id = (c: string, n: number) => c.repeat(20) + String(n).padStart(4, "0");
const A1 = id("A", 1), A2 = id("A", 2), B1 = id("B", 1), B2 = id("B", 2);
const D1 = id("D", 1), D2 = id("D", 2), E1 = id("E", 1), E2 = id("E", 2);
const PROJ = id("F", 1), PL = id("1", 1), AL = id("1", 2), BL = id("1", 3);
const T1 = id("2", 1), T2 = id("2", 2);

interface Cfg { id: string; label: string; inside: string[]; nameLine?: string | null; before?: string[] }
const block = (c: Cfg) => ["", `\t\t${c.id} /* ${c.label} */ = {`, "\t\t\tisa = XCBuildConfiguration;",
  ...(c.before ?? []).map((l) => `\t\t\t${l}`), "\t\t\tbuildSettings = {",
  ...c.inside.map((l) => `\t\t\t\t${l}`), "\t\t\t};",
  ...(c.nameLine === null ? [] : [`\t\t\t${c.nameLine ?? `name = ${c.label};`}`]), "\t\t};"].join("\n");
interface Ind { item?: string; close?: string }
const listObj = (x: string, ids: string[], o: Ind = {}) =>
  `\t\t${x} /* Build configuration list */ = {\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n` +
  ids.map((i) => `${o.item ?? "\t\t\t\t"}${i} /* configuration */,\n`).join("") +
  `${o.close ?? "\t\t\t"});\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t};\n`;
interface Over {
  pl?: string[]; al?: string[]; bl?: string[]; plInd?: Ind; alInd?: Ind; targetsInd?: Ind;
  root?: string;
}
const outside = (o: Over = {}) =>
  `\n\t\t${PROJ} /* Project object */ = {\n\t\t\tisa = PBXProject;\n` +
  `\t\t\tattributes = {\n\t\t\t\tBuildIndependentTargetsInParallel = 1;\n\t\t\t\tTargetAttributes = {\n` +
  `\t\t\t\t\t${T1} = {\n\t\t\t\t\t\tCreatedOnToolsVersion = 16.0;\n\t\t\t\t\t};\n\t\t\t\t};\n\t\t\t};\n` +
  `\t\t\tbuildConfigurationList = ${PL} /* Build configuration list for PBXProject "LabelLeaf" */;\n` +
  `\t\t\tcompatibilityVersion = "Xcode 14.0";\n\t\t\tknownRegions = (\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t);\n` +
  `\t\t\tmainGroup = ${id("3", 1)};\n\t\t\tproductRefGroup = ${id("3", 2)} /* Products */;\n` +
  `\t\t\ttargets = (\n${[T1, T2].map((x) => `${o.targetsInd?.item ?? "\t\t\t\t"}${x} /* target */,\n`).join("")}` +
  `${o.targetsInd?.close ?? "\t\t\t"});\n\t\t};\n` +
  listObj(PL, o.pl ?? [D1, D2], o.plInd) + listObj(AL, o.al ?? [A1, A2], o.alInd) +
  listObj(BL, o.bl ?? [B1, B2]) +
  `\t\t${T1} /* LabelLeaf */ = {\n\t\t\tisa = PBXNativeTarget;\n` +
  `\t\t\tbuildConfigurationList = ${AL} /* Build configuration list */;\n` +
  `\t\t\tbuildPhases = (\n\t\t\t\t${id("4", 1)} /* Sources */,\n\t\t\t);\n\t\t\tdependencies = (\n\t\t\t);\n` +
  `\t\t\tname = LabelLeaf;\n\t\t\tpackageProductDependencies = (\n\t\t\t\t${id("6", 4)} /* ExpoIap */,\n\t\t\t);\n` +
  `\t\t\tproductReference = ${id("5", 1)} /* LabelLeaf.app */;\n\t\t\tproductType = "com.apple.product-type.application";\n\t\t};\n` +
  `\t\t${T2} /* ExpoIap */ = {\n\t\t\tisa = PBXNativeTarget;\n` +
  `\t\t\tbuildConfigurationList = ${BL} /* Build configuration list */;\n\t\t\tname = ExpoIap;\n\t\t};\n` +
  `\t\t${id("6", 1)} /* AppDelegate.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${id("6", 2)}; };\n` +
  `\t\t${id("4", 2)} /* Shell */ = {\n\t\t\tisa = PBXShellScriptBuildPhase;\n` +
  `\t\t\tshellScript = "echo PBXProject XCConfigurationList rootObject targets buildConfigurationList {x} (y);\\n";\n\t\t};\n` +
  `\t\t${id("7", 1)} = {\n\t\t\tisa = XCRemoteSwiftPackageReference;\n` +
  `\t\t\trepositoryURL = "https://example.invalid/pkg;a {x}";\n\t\t\trequirement = {\n\t\t\t\tkind = upToNextMajorVersion;\n\t\t\t};\n\t\t};\n` +
  `\t\t${id("6", 4)} /* ExpoIap */ = {\n\t\t\tisa = XCSwiftPackageProductDependency;\n\t\t\tpackage = ${id("7", 1)};\n\t\t\tproductName = ExpoIap;\n\t\t};\n`;
const project = (configs: Cfg[], o: Over = {}, out = outside(o)) =>
  `// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {\n\t};\n\tobjectVersion = 54;\n\tobjects = {\n` +
  `/* Begin XCBuildConfiguration section */${configs.map(block).join("")}\n/* End XCBuildConfiguration section */${out}\t};\n` +
  (o.root ?? `\trootObject = ${PROJ} /* Project object */;\n`) + `}\n`;
const cfg = (x: string, label: string, inside: string[], over: Partial<Cfg> = {}): Cfg =>
  ({ id: x, label, inside, ...over });
const app = (x: string, n: string, e: string[] = [], o: Partial<Cfg> = {}) =>
  cfg(x, n, ["CODE_SIGN_STYLE = Automatic;", ...e, `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`], o);
const level = (x: string, n: string, e: string[] = [], o: Partial<Cfg> = {}) =>
  cfg(x, n, ["ALWAYS_SEARCH_USER_PATHS = NO;", ...e], o);
const foreign = (x: string, n: string, e: string[] = [], o: Partial<Cfg> = {}) =>
  cfg(x, n, ["CODE_SIGN_STYLE = Automatic;", ...e, 'PRODUCT_BUNDLE_IDENTIFIER = "org.cocoapods.ExpoIap";'], o);
const base = (): Cfg[] => [
  app(A1, "Debug"), app(A2, "Release"),
  level(D1, "Debug", [GEN]), level(D2, "Release"),
  foreign(B1, "Debug", ["SKIP_INSTALL = YES;"]), foreign(B2, "Release", ["SKIP_INSTALL = YES;"]),
];
const swap = (x: string, c: Cfg) => base().map((b) => (b.id === x ? c : b));
const run = (configs: Cfg[], o: Over = {}) => scopeSigning(project(configs, o), OPTS);
const count = (t: string, n: string) => t.split(n).length - 1;

describe("repair14 explicit unique configuration names in every list", () => {
  it("a realistic proof reads quoted plain names, a unique Beta, and signs only the app", () => {
    const configs = [
      app(A1, "Debug", ['"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;', "name = NotTheConfigurationName;"],
        { before: [`baseConfigurationReference = ${id("E", 9)} /* Pods.debug.xcconfig */;`] }),
      app(A2, "Release", [GEN], { nameLine: 'name = "Release";' }),
      level(D1, "Debug", [GEN, "SDKROOT = iphoneos;"]), level(D2, "Release", [GEN]),
      foreign(B1, "Debug", ["SKIP_INSTALL = YES;"]),
      foreign(B2, "Release", ["PROVISIONING_PROFILE = old;", "SKIP_INSTALL = YES;"]),
      level(E1, "Beta"), foreign(E2, "Candidate", [], { nameLine: 'name = "Release Candidate";' }),
    ];
    const r = run(configs, { al: [A1, A2, E1], bl: [B1, B2, E2] });
    expect(r.generatedConditionalIdentityCleared).toBe(3);
    expect(r.legacyCleared).toBe(1);
    expect(r.baseConfigurationReferences).toBe(1);
    expect(r.signed).toEqual([{ id: A1, name: "Debug" }, { id: A2, name: "Release" }]);
    expect(count(r.text, 'CODE_SIGN_IDENTITY = "Apple Distribution";')).toBe(2);
    expect(r.text).toContain('"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;');
    const report = signingReport("project.pbxproj", r, OPTS);
    expect(report).toContain("exactly one explicit nonempty direct name line, never its header comment");
    expect(report).toContain("names unique within each list");
    expect(report).toContain("may carry any leading whitespace or none, spaces, tabs, and a nonbreaking space included");
    expect(report).toContain("No other line has an indentation restriction in this parser");
    expect(report).not.toContain("space indented, nested");
    const again = scopeSigning(r.text, OPTS);
    expect(again.text).toBe(r.text);
    expect(again.generatedConditionalIdentityCleared).toBe(0);
    // No proof needed, no ownership or name graph demanded, exactly as stated.
    expect(scopeSigning(project([app(A1, "Debug", [GEN]), app(A2, "Release")], {}, ""), OPTS)
      .generatedConditionalIdentityCleared).toBe(1);
  });

  it("every duplicate name audit case refuses, in the app, package, and project lists", () => {
    const cases: [string, Cfg[], Over][] = [
      ["second no bundle Debug in the app list", [...base(), level(E1, "Debug")], { al: [A1, A2, E1] }],
      ["second no bundle Release in the app list", [...base(), level(E1, "Release")], { al: [A1, A2, E1] }],
      ["second foreign Release in the app list", [...base(), foreign(E1, "Release")], { al: [A1, A2, E1] }],
      ["second foreign Debug in the app list", [...base(), foreign(E1, "Debug")], { al: [A1, A2, E1] }],
      ["TEST_HOST Debug in the app list",
        [...base(), cfg(E1, "Debug", ['TEST_HOST = "$(BUILT_PRODUCTS_DIR)/LabelLeaf.app/LabelLeaf";',
          'BUNDLE_LOADER = "$(TEST_HOST)";'])], { al: [A1, A2, E1] }],
      ["TEST_HOST Release in the app list",
        [...base(), cfg(E1, "Release", ['TEST_HOST = "$(BUILT_PRODUCTS_DIR)/LabelLeaf.app/LabelLeaf";'])],
        { al: [A1, A2, E1] }],
      ["duplicate Debug in the package list", [...base(), foreign(E1, "Debug")], { bl: [B1, B2, E1] }],
      ["duplicate Release in the package list", [...base(), level(E1, "Release")], { bl: [B1, B2, E1] }],
      ["duplicate Debug in the project list", [...base(), level(E1, "Debug")], { pl: [D1, D2, E1] }],
      ["duplicate app Debug quoted", [...base(), level(E1, "Debug", [], { nameLine: 'name = "Debug";' })],
        { al: [A1, A2, E1] }],
      ["duplicate package Debug quoted", [...base(), foreign(E1, "Debug", [], { nameLine: 'name = "Debug";' })],
        { bl: [B1, B2, E1] }],
      ["duplicate project Release quoted", [...base(), level(E1, "Release", [], { nameLine: 'name = "Release";' })],
        { pl: [D1, D2, E1] }],
      ["quoted key duplicate in the app list", [...base(), level(E1, "Debug", [], { nameLine: '"name" = Debug;' })],
        { al: [A1, A2, E1] }],
      ["app Debug renamed Beta beside a no bundle Debug",
        [...swap(A1, app(A1, "Debug", [], { nameLine: "name = Beta;" })), level(E1, "Debug")],
        { al: [A1, A2, E1] }],
    ];
    // Escaped duplicates in every old style plist spelling, in every list: the escaped
    // value refuses outright, never compared raw and waved past as another name.
    const escapes: [string, string][] = [
      ["ordinary", 'name = "De\\bug";'], ["unicode", 'name = "\\U0044ebug";'],
      ["octal", 'name = "\\104ebug";'], ["unquoted ordinary", "name = De\\bug;"],
    ];
    for (const [kind, nameLine] of escapes) {
      cases.push([`${kind} escaped duplicate Debug in the app list`,
        [...base(), level(E1, "Debug", [], { nameLine })], { al: [A1, A2, E1] }]);
      cases.push([`${kind} escaped duplicate Debug in the package list`,
        [...base(), foreign(E1, "Debug", [], { nameLine })], { bl: [B1, B2, E1] }]);
      cases.push([`${kind} escaped duplicate Debug in the project list`,
        [...base(), level(E1, "Debug", [], { nameLine })], { pl: [D1, D2, E1] }]);
    }
    for (const [name, configs, o] of cases) {
      expect(() => run(configs, o), name).toThrow(/ownership/);
    }
  });

  it("unnamed, empty, control, and unplaceable names refuse wherever they stand", () => {
    const cases: [string, Cfg[], Over][] = [
      ["app Debug named by comment alone", swap(A1, app(A1, "Debug", [], { nameLine: null })), {}],
      ["app Release named by comment alone", swap(A2, app(A2, "Release", [], { nameLine: null })), {}],
      ["unnamed package configuration", swap(B1, foreign(B1, "Debug", [], { nameLine: null })), {}],
      ["unnamed project configuration", swap(D2, level(D2, "Release", [], { nameLine: null })), {}],
      ["unnamed extra in the app list", [...base(), level(E1, "Beta", [], { nameLine: null })],
        { al: [A1, A2, E1] }],
      ["unnamed extra in the package list", [...base(), foreign(E1, "Beta", [], { nameLine: null })],
        { bl: [B1, B2, E1] }],
      ["empty quoted name", [...base(), level(E1, "Beta", [], { nameLine: 'name = "";' })], { al: [A1, A2, E1] }],
      ["empty unquoted name", [...base(), level(E1, "Beta", [], { nameLine: "name = ;" })], { al: [A1, A2, E1] }],
      ["whitespace only name", [...base(), level(E1, "Beta", [], { nameLine: 'name = "  ";' })],
        { al: [A1, A2, E1] }],
      ["surrounding space name", [...base(), level(E1, "Debug", [], { nameLine: 'name = " Debug ";' })],
        { al: [A1, A2, E1] }],
      ["trailing nonbreaking space name",
        [...base(), level(E1, "Debug", [], { nameLine: 'name = "Debug\u00A0";' })], { al: [A1, A2, E1] }],
      ["C0 control name", [...base(), level(E1, "Beta", [], { nameLine: 'name = "Be\u0001ta";' })],
        { al: [A1, A2, E1] }],
      ["delete control name", [...base(), level(E1, "Beta", [], { nameLine: 'name = "Be\u007fta";' })],
        { bl: [B1, B2, E1] }],
      ["C1 control name", [...base(), level(E1, "Beta", [], { nameLine: 'name = "Be\u0085ta";' })],
        { pl: [D1, D2, E1] }],
      ["invisible format name", [...base(), level(E1, "Debug", [], { nameLine: 'name = "Debug\u200b";' })],
        { al: [A1, A2, E1] }],
      ["conditional name key", swap(B1, foreign(B1, "Debug", [], { nameLine: '"name[sdk=iphoneos*]" = Debug;' })), {}],
      ["space padded name key", swap(B1, foreign(B1, "Debug", [], { nameLine: '"name " = Debug;' })), {}],
      ["escaped name key", swap(B1, foreign(B1, "Debug", [], { nameLine: '"na\\me" = Debug;' })), {}],
      ["name stated twice", swap(B1, foreign(B1, "Debug", [], { before: ["name = Debug;"] })), {}],
      ["name holds a list", [...base(), level(E1, "Beta", [], { nameLine: "name = (Beta);" })],
        { al: [A1, A2, E1] }],
      ["name holds data", [...base(), level(E1, "Beta", [], { nameLine: "name = <abcd>;" })],
        { al: [A1, A2, E1] }],
      ["name holds bare prose", [...base(), level(E1, "Beta", [], { nameLine: "name = Beta extra;" })],
        { al: [A1, A2, E1] }],
      ["escaped app name itself", swap(A1, app(A1, "Debug", [], { nameLine: 'name = "\\U0044ebug";' })), {}],
      ["escaped package name itself", swap(B1, foreign(B1, "Debug", [], { nameLine: 'name = "\\104ebug";' })), {}],
    ];
    for (const [name, configs, o] of cases) {
      expect(() => run(configs, o), name).toThrow(/ownership/);
    }
  });
});

describe("repair14 indentation cases, current exact claim in repair15", () => {
  it("list items and list closings read in spaces, no indentation, nonbreaking spaces, and tabs", () => {
    // The six audit A probes first, then the same rule at every item and closing.
    const audit: [string, Over][] = [
      ["targets item sixteen spaces", { targetsInd: { item: " ".repeat(16) } }],
      ["targets closing twelve spaces", { targetsInd: { close: " ".repeat(12) } }],
      ["project buildConfigurations item sixteen spaces", { plInd: { item: " ".repeat(16) } }],
      ["targets item no indentation", { targetsInd: { item: "" } }],
      ["targets item nonbreaking spaces", { targetsInd: { item: "\u00A0".repeat(4) } }],
      ["configuration list closing no indentation", { plInd: { close: "" } }],
    ];
    const indents: [string, string][] = [
      ["spaces", " ".repeat(16)], ["none", ""], ["nonbreaking", "\u00A0".repeat(3)],
      ["tabs", "\t\t\t\t"], ["mixed", " \t \u00A0"],
    ];
    const cases: [string, Over][] = [...audit];
    for (const [kind, ind] of indents) {
      cases.push([`targets item ${kind}`, { targetsInd: { item: ind } }]);
      cases.push([`targets closing ${kind}`, { targetsInd: { close: ind } }]);
      cases.push([`project list item ${kind}`, { plInd: { item: ind } }]);
      cases.push([`project list closing ${kind}`, { plInd: { close: ind } }]);
      cases.push([`app list item ${kind}`, { alInd: { item: ind } }]);
      cases.push([`app list closing ${kind}`, { alInd: { close: ind } }]);
    }
    for (const [name, o] of cases) {
      const r = run(base(), o);
      expect(r.generatedConditionalIdentityCleared, name).toBe(1);
      expect(r.signed.map((c) => c.id), name).toEqual([A1, A2]);
    }
  });

  it("every tab required line refuses in other indentation", () => {
    const good = outside();
    const mutated: [string, string][] = [
      ["ownership object header spaces", good.replace(`\t\t${PL} /*`, `        ${PL} /*`)],
      ["ownership object header none", good.replace(`\t\t${PL} /*`, `${PL} /*`)],
      ["ownership object closing spaces",
        good.replace("defaultConfigurationName = Release;\n\t\t};", "defaultConfigurationName = Release;\n        };")],
      ["ownership isa spaces", good.replace("\t\t\tisa = XCConfigurationList;", "            isa = XCConfigurationList;")],
      ["buildConfigurationList spaces",
        good.replace(`\t\t\tbuildConfigurationList = ${AL}`, `            buildConfigurationList = ${AL}`)],
      ["buildConfigurationList nonbreaking",
        good.replace(`\t\t\tbuildConfigurationList = ${AL}`, `\u00A0\u00A0\u00A0buildConfigurationList = ${AL}`)],
      ["targets opening spaces", good.replace("\t\t\ttargets = (", "            targets = (")],
      ["targets opening none", good.replace("\t\t\ttargets = (", "targets = (")],
      ["buildConfigurations opening spaces",
        good.replace("\t\t\tbuildConfigurations = (", "            buildConfigurations = (")],
      ["buildConfigurations opening nonbreaking",
        good.replace("\t\t\tbuildConfigurations = (", "\u00A0\u00A0\u00A0buildConfigurations = (")],
      ["project header spaces", good.replace(`\t\t${PROJ} /*`, `        ${PROJ} /*`)],
      ["target isa spaces", good.replace("\t\t\tisa = PBXNativeTarget;", "            isa = PBXNativeTarget;")],
    ];
    for (const [name, out] of mutated) {
      expect(out, name).not.toBe(good);
      expect(() => scopeSigning(project(base(), {}, out), OPTS), name).toThrow(/ownership/);
    }
    for (const [name, root] of [
      ["root spaces", `    rootObject = ${PROJ};\n`], ["root none", `rootObject = ${PROJ};\n`],
      ["root nonbreaking", `\u00A0rootObject = ${PROJ};\n`], ["root two tabs", `\t\trootObject = ${PROJ};\n`],
    ] as [string, string][]) {
      expect(() => run(base(), { root }), name).toThrow(/ownership/);
    }
    const text = project(base());
    expect(() => scopeSigning(text.replace(`\t\t${A1} /* Debug */`, `        ${A1} /* Debug */`), OPTS),
      "configuration header spaces").toThrow();
    expect(() => scopeSigning(text.replace("\t\t\tname = Debug;\n\t\t};", "\t\t\tname = Debug;\n        };"), OPTS),
      "configuration closing spaces").toThrow();
  });
});
