import { describe, expect, it, vi } from "vitest";
import { scopeSigning, signingReport } from "../../scripts/ios-signing-scope";

vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR15. Repair14 audit A cleared and audit B did not, on claim width
// only. The script, its runtime signing report, and the readiness document said in section
// root, target, list, or configuration ownership fails closed, while a plain PBXProject,
// native target, aggregate target, or XCConfigurationList moved inside the
// XCBuildConfiguration section, unchanged with no duplicate left behind, was accepted with
// only the app signed. Sections are comments and the whole plist parse places such an entry,
// so repair15 narrows the words to the parser and false fails no unambiguous placement.
// Only configuration blocks are forced into the one section, the stated scan exceptions
// stand, and a duplicate or hidden ownership object or key between the markers still fails
// under the same graph and line rules. Audit B also measured the buildSettings closing
// restricted to exactly three tabs or two or more ordinary spaces while no claim enumerated
// it, and a stale Repair13 label in the readiness document. Repair15 enumerates every
// indentation restriction and corrects the labels. No parser behavior changes here.
// The first real build run stays as written: GitHub run 49463892395 on December 14, 2026,
// branch labelleaf-vc4 at 7b9541c2aec36732274d71c9345630528273994d, store build number 1,
// build number 2, upload off, failed closed on a Debug conditional CODE_SIGN_IDENTITY, no
// IPA. Hand made fixtures prove no runner, archive, codesign, IPA, simulator, phone,
// printer, purchase, restore, or review.

const APP = "com.gatheringmoss.labelleaf";
const OPTS = { bundleId: APP, profile: "LabelLeaf App Store", team: "TEAM123456" };
const GEN = '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone Developer";';
const id = (c: string, n: number) => c.repeat(20) + String(n).padStart(4, "0");
const A1 = id("A", 1), A2 = id("A", 2), B1 = id("B", 1), D1 = id("D", 1), D2 = id("D", 2);
const E1 = id("E", 1), E2 = id("E", 2), PROJ = id("F", 1);
const PL = id("1", 1), AL = id("1", 2), BL = id("1", 3), GL = id("1", 4), LL = id("1", 5);
const T1 = id("2", 1), T2 = id("2", 2), T3 = id("2", 3), T4 = id("2", 4), T9 = id("2", 9);

interface Cfg { id: string; name: string; inside: string[]; close?: string }
const block = (c: Cfg) => ["", `\t\t${c.id} /* ${c.name} */ = {`, "\t\t\tisa = XCBuildConfiguration;",
  "\t\t\tbuildSettings = {", ...c.inside.map((l) => `\t\t\t\t${l}`), c.close ?? "\t\t\t};",
  `\t\t\tname = ${c.name};`, "\t\t};"].join("\n");
const configs = (gen = true, a1Close?: string): Cfg[] => [
  { id: A1, name: "Debug", close: a1Close, inside: ["CODE_SIGN_STYLE = Automatic;", `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`] },
  { id: A2, name: "Release", inside: [`PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`] },
  { id: D1, name: "Debug", inside: ["SDKROOT = iphoneos;", ...(gen ? [GEN] : [])] },
  { id: D2, name: "Release", inside: ["SDKROOT = iphoneos;"] },
  { id: B1, name: "Debug", inside: ["SKIP_INSTALL = YES;", 'PRODUCT_BUNDLE_IDENTIFIER = "org.cocoapods.ExpoIap";'] },
  { id: E1, name: "Beta", inside: ["ALWAYS_SEARCH_USER_PATHS = NO;"] },
  { id: E2, name: "Debug", inside: ["ALWAYS_SEARCH_USER_PATHS = NO;"] },
];
const listObj = (x: string, ids: string[]) =>
  `\t\t${x} /* Build configuration list */ = {\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n` +
  ids.map((i) => `\t\t\t\t${i} /* configuration */,\n`).join("") +
  `\t\t\t);\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t};\n`;
const projObj = (x = PROJ) =>
  `\t\t${x} /* Project object */ = {\n\t\t\tisa = PBXProject;\n` +
  `\t\t\tattributes = {\n\t\t\t\tBuildIndependentTargetsInParallel = 1;\n\t\t\t};\n` +
  `\t\t\tbuildConfigurationList = ${PL} /* Build configuration list */;\n` +
  `\t\t\tcompatibilityVersion = "Xcode 14.0";\n\t\t\tknownRegions = (\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t);\n` +
  `\t\t\tmainGroup = ${id("3", 1)};\n\t\t\ttargets = (\n` +
  [T1, T2, T3, T4].map((t) => `\t\t\t\t${t} /* target */,\n`).join("") + `\t\t\t);\n\t\t};\n`;
const targetObj = (x: string, list: string, isa = "PBXNativeTarget", name = "LabelLeaf", extra = "") =>
  `\t\t${x} /* ${name} */ = {\n\t\t\tisa = ${isa};\n` +
  `\t\t\tbuildConfigurationList = ${list} /* Build configuration list */;\n${extra}` +
  `\t\t\tname = ${name};\n\t\t};\n`;
const entries: Record<string, string> = {
  project: projObj(),
  projectList: listObj(PL, [D1, D2]),
  appList: listObj(AL, [A1, A2]),
  packageList: listObj(BL, [B1]),
  aggregateList: listObj(GL, [E1]),
  legacyList: listObj(LL, [E2]),
  appTarget: targetObj(T1, AL, "PBXNativeTarget", "LabelLeaf",
    `\t\t\tproductReference = ${id("5", 1)} /* LabelLeaf.app */;\n\t\t\tproductType = "com.apple.product-type.application";\n`),
  packageTarget: targetObj(T2, BL, "PBXNativeTarget", "ExpoIap"),
  aggregateTarget: targetObj(T3, GL, "PBXAggregateTarget", "Everything"),
  legacyTarget: targetObj(T4, LL, "PBXLegacyTarget", "Docs"),
  group: `\t\t${id("3", 1)} /* LabelLeaf */ = {\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n\t\t\t\t${id("6", 2)} /* AppDelegate.swift */,\n\t\t\t);\n\t\t\tpath = LabelLeaf;\n\t\t\tsourceTree = "<group>";\n\t\t};\n`,
  shell: `\t\t${id("4", 2)} /* Shell */ = {\n\t\t\tisa = PBXShellScriptBuildPhase;\n` +
    `\t\t\tshellScript = "echo PBXProject XCConfigurationList rootObject targets buildConfigurationList {x} (y);";\n\t\t};\n`,
  buildFile: `\t\t${id("6", 1)} /* AppDelegate.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${id("6", 2)}; };\n`,
};
interface Over {
  moved?: string[]; omit?: string[]; inSection?: string; outside?: string;
  gen?: boolean; a1Close?: string; endAfterRoot?: boolean; noEntries?: boolean;
}
const project = (o: Over = {}) => {
  const moved = new Set(o.moved ?? []);
  const omit = new Set(o.omit ?? []);
  const keys = o.noEntries ? [] : Object.keys(entries).filter((k) => !omit.has(k));
  const inside = keys.filter((k) => moved.has(k)).map((k) => entries[k]).join("");
  const outside = keys.filter((k) => !moved.has(k)).map((k) => entries[k]).join("");
  const head = `// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {\n\t};\n\tobjectVersion = 54;\n\tobjects = {\n` +
    `/* Begin XCBuildConfiguration section */${configs(o.gen ?? true, o.a1Close).map(block).join("")}\n` +
    inside + (o.inSection ?? "");
  const tail = outside + (o.outside ?? "") + `\t};\n\trootObject = ${PROJ} /* Project object */;\n`;
  return o.endAfterRoot
    ? head + tail + `/* End XCBuildConfiguration section */\n}\n`
    : head + `/* End XCBuildConfiguration section */\n` + tail + `}\n`;
};
const count = (t: string, n: string) => t.split(n).length - 1;
const onlyApp = (text: string, name: string) => {
  const r = scopeSigning(text, OPTS);
  expect(r.generatedConditionalIdentityCleared, name).toBe(1);
  expect(r.signed, name).toEqual([{ id: A1, name: "Debug" }, { id: A2, name: "Release" }]);
  expect(count(r.text, "CODE_SIGN_STYLE = Manual;"), name).toBe(2);
  expect(count(r.text, 'CODE_SIGN_IDENTITY = "Apple Distribution";'), name).toBe(2);
  return r;
};

describe("repair15 section position, whole plist placement", () => {
  it("each plain ownership or ordinary entry moved between the markers signs only the app", () => {
    // The four repair14 audit B probes are project, packageTarget, aggregateTarget, and
    // packageList, each moved unchanged with no duplicate left behind. The rest are their
    // neighbours: every list and target class, the app target, and ordinary objects.
    for (const key of Object.keys(entries)) onlyApp(project({ moved: [key] }), `${key} in section`);
    onlyApp(project({ moved: Object.keys(entries) }), "every entry in section");
    // The end marker after the top level rootObject puts the root itself between the markers.
    onlyApp(project({ moved: Object.keys(entries), endAfterRoot: true }), "root and every entry in section");
    onlyApp(project({ endAfterRoot: true }), "end marker after root");
    // Commented text is no object: a commented duplicate target beside the plain proof
    // changes nothing, and the same shape in code refuses in the next test.
    const plain = `\t\t${T2} = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildConfigurationList = ${BL};\n\t\t};\n`;
    onlyApp(project({ inSection: `/*\n${plain}*/\n` }), "commented duplicate in section");
    const r = onlyApp(project({ moved: ["project", "packageTarget", "aggregateTarget", "packageList"] }), "audit B four");
    const report = signingReport("project.pbxproj", r, OPTS);
    expect(report).toContain("Only configuration blocks are forced into the one section");
    expect(report).toContain("its section position alone neither hides it nor refuses it");
    expect(report).toContain("exactly three tabs or two or more ordinary spaces");
    expect(report).toContain("No other line has an indentation restriction in this parser");
    expect(report).toContain("A proof run only, in addition");
    expect(report).not.toContain("in section root");
    expect(report).not.toContain("no other line's indentation is claimed tab exact");
    expect(scopeSigning(r.text, OPTS).text).toBe(r.text);
  });

  it("a duplicate or hidden ownership object or key between the markers still fails", () => {
    const cases: [string, Over][] = [
      ["second project in section", { inSection: projObj(id("F", 2)) }],
      ["duplicate target id in section", { inSection: entries.packageTarget }],
      ["duplicate list id in section", { inSection: entries.packageList }],
      ["duplicate project id in section", { inSection: entries.project }],
      ["sharing target in section", { inSection: targetObj(T9, AL, "PBXNativeTarget", "Other") }],
      ["aggregate sharing app list in section", { inSection: targetObj(T9, AL, "PBXAggregateTarget", "Other") }],
      ["unreferenced list in section", { inSection: listObj(id("1", 9), [E1]) }],
      ["compact target in section", { inSection: `\t\t${T9} = {isa = PBXNativeTarget; buildConfigurationList = ${BL}; };\n` }],
      ["quoted isa target in section", { inSection: `\t\t${T9} = {\n\t\t\tisa = "PBXNativeTarget";\n\t\t};\n` }],
      ["quoted object id in section", { inSection: `\t\t"${T9}" = {\n\t\t\tisa = PBXGroup;\n\t\t};\n` }],
      ["escaped ownership key in section", { inSection: `\t\t${T9} = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\t"buildConfiguration\\List" = ${BL};\n\t\t};\n` }],
      ["conditional ownership key in section", { inSection: `\t\t${T9} = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\t"buildConfigurationList[sdk=iphoneos*]" = ${BL};\n\t\t};\n` }],
      ["nested ownership key in section", { inSection: `\t\t${id("3", 9)} = {\n\t\t\tisa = PBXGroup;\n\t\t\tattributes = {\n\t\t\t\tbuildConfigurationList = ${PL};\n\t\t\t};\n\t\t};\n` }],
      ["stray ownership key in section", { inSection: `\t\tbuildConfigurationList = ${PL};\n` }],
      ["stray watched line in section", { inSection: `\t\tCODE_SIGN_STYLE = Manual;\n` }],
      ["watched word on a moved target line, stated scan", { omit: ["packageTarget"],
        inSection: targetObj(T2, BL, "PBXNativeTarget", "ExpoIap", `\t\t\tnote = "CODE_SIGN_STYLE";\n`) }],
      ["class word in a quoted group value in section, stated scan",
        { inSection: `\t\t${id("3", 9)} = {\n\t\t\tisa = PBXGroup;\n\t\t\tname = "XCBuildConfiguration";\n\t\t};\n` }],
      ["class word in a quoted value outside, stated scan",
        { outside: `\t\t${id("3", 9)} = {\n\t\t\tisa = PBXGroup;\n\t\t\tname = "XCBuildConfiguration";\n\t\t};\n` }],
      ["configuration outside the section", { outside: `${block({ id: id("E", 9), name: "Beta", inside: ["SDKROOT = iphoneos;"] })}\n` }],
      ["project only in a comment", { omit: ["project"],
        inSection: `/*\n\t\t${PROJ} = {\n\t\t\tisa = PBXProject;\n\t\t\tbuildConfigurationList = ${PL};\n\t\t\ttargets = (\n\t\t\t);\n\t\t};\n*/\n` }],
      ["space indented moved project header", { omit: ["project"],
        inSection: entries.project.replace(`\t\t${PROJ} /*`, `        ${PROJ} /*`) }],
      ["space indented moved list opening", { omit: ["packageList"],
        inSection: entries.packageList.replace("\t\t\tbuildConfigurations = (", "            buildConfigurations = (") }],
    ];
    for (const [name, o] of cases) {
      expect(() => scopeSigning(project(o), OPTS), name).toThrow();
    }
    // Hidden inside a configuration block, and the class word in a configuration value.
    const good = project();
    expect(() => scopeSigning(good.replace("\t\t\tbuildSettings = {",
      `${entries.packageTarget}\t\t\tbuildSettings = {`), OPTS), "target inside a block").toThrow();
    expect(() => scopeSigning(good.replace("CODE_SIGN_STYLE = Automatic;",
      'NOTE = "XCBuildConfiguration";'), OPTS), "class word in a block value").toThrow();
  });
});

describe("repair15 indentation, every restriction enumerated", () => {
  it("the buildSettings closing reads in exactly its stated shapes and no other", () => {
    const accepted: [string, string][] = [
      ["three tabs", "\t\t\t};"], ["two spaces", "  };"], ["three spaces", "   };"],
      ["twelve spaces", " ".repeat(12) + "};"], ["three tabs trailing comment", "\t\t\t}; /* generated */"],
      ["two spaces trailing comment", "  }; /* buildSettings */"], ["two spaces trailing spaces", "  };   "],
      ["two spaces trailing nonbreaking", "  };\u00A0"], ["three tabs trailing tab", "\t\t\t};\t"],
    ];
    for (const [name, close] of accepted) onlyApp(project({ a1Close: close }), name);
    const refused: [string, string][] = [
      ["none", "};"], ["one space", " };"], ["nonbreaking spaces", "\u00A0\u00A0};"],
      ["two tabs", "\t\t};"], ["four tabs", "\t\t\t\t};"], ["three tabs plus space", "\t\t\t };"],
      ["space then tabs", " \t\t\t};"], ["spaces then tab", "  \t};"], ["form feeds", "\f\f};"],
      ["em spaces", "\u2003\u2003};"], ["space before semicolon", "\t\t\t} ;"],
      ["trailing junk", "\t\t\t}; junk"],
    ];
    for (const [name, close] of refused) {
      expect(() => scopeSigning(project({ a1Close: close }), OPTS), name).toThrow();
    }
    // Every run, not a proof run only: no conditional, no ownership objects at all.
    expect(scopeSigning(project({ gen: false, noEntries: true, a1Close: "  };" }), OPTS).signed.length).toBe(2);
    expect(() => scopeSigning(project({ gen: false, noEntries: true, a1Close: " };" }), OPTS)).toThrow();
    // The configuration closing is the exact comment blanked line, trailing shapes included.
    const good = project();
    for (const [name, close] of [["trailing space", "\t\t}; "], ["trailing comment", "\t\t}; /* Debug */"],
      ["spaces", "        };"], ["three tabs", "\t\t\t};"]] as [string, string][]) {
      const text = good.replace("\t\t\tname = Debug;\n\t\t};", `\t\t\tname = Debug;\n${close}`);
      expect(text, name).not.toBe(good);
      expect(() => scopeSigning(text, OPTS), `configuration closing ${name}`).toThrow();
    }
  });

  it("configuration isa, opening, and body lines read in any leading whitespace or none", () => {
    let text = project();
    text = text.replace("\t\t\tisa = XCBuildConfiguration;", "\u00A0\u00A0isa = XCBuildConfiguration;");
    text = text.replace("\t\t\tbuildSettings = {", "buildSettings = {");
    text = text.replace("\t\t\t\tCODE_SIGN_STYLE = Automatic;", "\fCODE_SIGN_STYLE = Automatic;");
    text = text.replace(`\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = "${APP}";`,
      `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";\n\u2003LD_RUNPATH_SEARCH_PATHS = (\n"$(inherited)",\n\u00A0);`);
    text = text.replace("\t\t\tname = Debug;", "            name = Debug;");
    onlyApp(text, "any whitespace configuration lines");
    // An ordinary object line carries no indentation restriction either.
    onlyApp(project({ omit: ["group"],
      outside: entries.group.replaceAll("\t\t\t", " ").replace(`\t\t${id("3", 1)}`, id("3", 1)) }),
      "ordinary group in other indentation");
  });
});
