import { describe, expect, it, vi } from "vitest";
import { scopeSigning, signingReport, SIGNING_KEYS } from "../../scripts/ios-signing-scope";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, SIGNING SCOPE. These tests run the same function the workflow runs, on hand made
// project fixtures in Xcode shape, quoted conditional keys included: two app configurations that carry
// the bundle id, and other configurations that do not, such as the Swift package target expo-iap brings
// in and a project level configuration with no bundle id at all. Only the app configurations may carry
// the app profile. Anything less than exactly one Debug and one Release fails. These fixtures are hand
// made and prove nothing about the real prebuild project, Pods project, or package graph shapes beyond
// the December 14, 2026 real run fact that a Debug configuration carried a conditional
// CODE_SIGN_IDENTITY and this step failed closed with no IPA. The rest stay named residuals.

const APP = "com.gatheringmoss.labelleaf";
const OPTS = { bundleId: APP, profile: "LabelLeaf App Store", team: "TEAM123456" };

interface Config {
  id: string;
  name: string;
  /** Left out for a project level configuration, which carries no bundle id line at all. */
  bundle?: string;
  extra?: string;
}

const APP_DEBUG: Config = { id: "AAAAAAAAAAAAAAAAAAAA0001", name: "Debug", bundle: APP };
const APP_RELEASE: Config = { id: "AAAAAAAAAAAAAAAAAAAA0002", name: "Release", bundle: APP };
const PKG_DEBUG: Config = {
  id: "BBBBBBBBBBBBBBBBBBBB0001",
  name: "Debug",
  bundle: "org.cocoapods.ExpoIap",
  extra: 'PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store";',
};
const PKG_RELEASE: Config = { id: "BBBBBBBBBBBBBBBBBBBB0002", name: "Release", bundle: "org.cocoapods.ExpoIap" };
/** A project level configuration: no bundle id line, so it is neither the app nor a target. */
const PROJECT_RELEASE: Config = { id: "DDDDDDDDDDDDDDDDDDDD0002", name: "Release" };


// Repair11: no bundle is not proof of project level, so a fixture carrying a D block carries
// the real ownership objects too, the one PBXProject resolving through its buildConfigurationList
// to the XCConfigurationList naming those blocks.
// Repair13: that graph is closed, so the fixture carries the whole of it and not the
// project list alone. The plain rootObject in the project text names this PBXProject, each
// list is named by exactly one buildConfigurationList, every configuration present is owned exactly once, the
// app configurations stand in one list under one PBXNativeTarget, and the project targets
// list names exactly the target objects built here.
const ownership = (configs: Config[]) => {
  const level = configs.filter((c) => !c.bundle);
  if (level.length === 0) return "";
  const app = configs.filter((c) => c.bundle === APP);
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
function project(configs: Config[] = [APP_DEBUG, APP_RELEASE, PKG_DEBUG, PKG_RELEASE]): string {
  const body = configs
    .map(
      (c) => `
		${c.id} /* ${c.name} */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;
				CODE_SIGN_STYLE = Automatic;${c.extra ? `\n\t\t\t\t${c.extra}` : ""}${c.bundle ? `\n\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = "${c.bundle}";` : ""}
				PRODUCT_NAME = "$(TARGET_NAME)";
			};
			name = ${c.name};
		};`,
    )
    .join("");
  return `// !$*UTF8*$!
{
	archiveVersion = 1;
	objects = {

/* Begin XCBuildConfiguration section */${body}
/* End XCBuildConfiguration section */${ownership(configs)}	};
	rootObject = FFFFFFFFFFFFFFFFFFFF0001 /* Project object */;
}
`;
}

/** One configuration block, from its id to its closing brace. */
function configBlock(text: string, id: string): string {
  const start = text.indexOf(`${id} /*`);
  expect(start, `no configuration ${id}`).toBeGreaterThan(-1);
  const end = text.indexOf("\n\t\t};\n", start);
  return text.slice(start, end);
}

describe("only the app configurations carry the app profile", () => {
  const result = scopeSigning(project(), OPTS);

  it("names the two app configurations it signed", () => {
    expect(result.signed.map((c) => c.name).sort()).toEqual(["Debug", "Release"]);
    expect(result.signed.map((c) => c.id)).toEqual(["AAAAAAAAAAAAAAAAAAAA0001", "AAAAAAAAAAAAAAAAAAAA0002"]);
  });

  it("writes the profile, the manual style, the identity and the team on both", () => {
    for (const id of ["AAAAAAAAAAAAAAAAAAAA0001", "AAAAAAAAAAAAAAAAAAAA0002"]) {
      const block = configBlock(result.text, id);
      expect(block).toContain('PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store";');
      expect(block).toContain("CODE_SIGN_STYLE = Manual;");
      expect(block).toContain('CODE_SIGN_IDENTITY = "Apple Distribution";');
      expect(block).toContain("DEVELOPMENT_TEAM = TEAM123456;");
      expect(block).not.toContain("CODE_SIGN_STYLE = Automatic;");
    }
  });

  it("keeps the bundle id and the other settings as they were", () => {
    const debug = configBlock(result.text, "AAAAAAAAAAAAAAAAAAAA0001");
    expect(debug).toContain(`PRODUCT_BUNDLE_IDENTIFIER = "${APP}";`);
    expect(debug).toContain('PRODUCT_NAME = "$(TARGET_NAME)";');
  });

  it("removes every signing key from the Swift package configurations", () => {
    for (const id of ["BBBBBBBBBBBBBBBBBBBB0001", "BBBBBBBBBBBBBBBBBBBB0002"]) {
      const block = configBlock(result.text, id);
      for (const key of SIGNING_KEYS) expect(block, `${id} still carries ${key}`).not.toContain(key);
      expect(block).toContain('PRODUCT_BUNDLE_IDENTIFIER = "org.cocoapods.ExpoIap";');
    }
    expect(result.cleared.map((c) => c.id)).toEqual(["BBBBBBBBBBBBBBBBBBBB0001", "BBBBBBBBBBBBBBBBBBBB0002"]);
  });

  it("is stable when it runs twice, so a rerun cannot drift", () => {
    const again = scopeSigning(result.text, OPTS);
    expect(again.text).toBe(result.text);
    expect(again.signed).toHaveLength(2);
  });
});

describe("the scope fails closed on any doubt", () => {
  it("refuses a project with no configuration for the app", () => {
    expect(() => scopeSigning(project(), { ...OPTS, bundleId: "com.example.other" })).toThrow(
      /no build configuration carries com\.example\.other/,
    );
  });

  it("refuses three app configurations", () => {
    const extra: Config = { id: "AAAAAAAAAAAAAAAAAAAA0003", name: "Release", bundle: APP };
    expect(() => scopeSigning(project([APP_DEBUG, APP_RELEASE, extra, PKG_RELEASE]), OPTS)).toThrow(
      /not exactly one Debug and one Release \(found 3/,
    );
  });

  it("refuses two app configurations with the same name", () => {
    const twin: Config = { id: "AAAAAAAAAAAAAAAAAAAA0003", name: "Debug", bundle: APP };
    expect(() => scopeSigning(project([APP_DEBUG, twin, PKG_RELEASE]), OPTS)).toThrow(
      /not exactly one Debug and one Release \(found 2: Debug, Debug\)/,
    );
  });

  it("refuses a project with no build configuration section", () => {
    expect(() => scopeSigning("{\n\tobjects = {\n\t};\n}\n", OPTS)).toThrow(/not exactly one section/);
  });

  it("refuses to run without a profile or a team", () => {
    expect(() => scopeSigning(project(), { ...OPTS, profile: "" })).toThrow(/required/);
    expect(() => scopeSigning(project(), { ...OPTS, team: "" })).toThrow(/required/);
  });

  it("refuses a signing key repeated inside one configuration", () => {
    const twice = {
      ...APP_DEBUG,
      extra: 'CODE_SIGN_IDENTITY = "iPhone Developer";\n\t\t\t\tCODE_SIGN_IDENTITY = "Apple Development";',
    };
    expect(() => scopeSigning(project([twice, APP_RELEASE, PKG_RELEASE]), OPTS)).toThrow(
      /has CODE_SIGN_IDENTITY more than once/,
    );
  });

  it("refuses a conditional signing key rather than guessing which one wins", () => {
    // A simulator condition, never the one generated sdk=iphoneos* identity repair10 removes.
    const conditional = {
      ...APP_RELEASE,
      extra: 'CODE_SIGN_IDENTITY[sdk=iphonesimulator*] = "Apple Development";',
    };
    expect(() => scopeSigning(project([APP_DEBUG, conditional, PKG_RELEASE]), OPTS)).toThrow(
      /conditional signing key CODE_SIGN_IDENTITY/,
    );
  });

  it("refuses a configuration block the parser cannot see", () => {
    const hidden = project().replace(
      "/* Begin XCBuildConfiguration section */",
      "/* Begin XCBuildConfiguration section */\n\t\tSHORTID /* Hidden */ = {\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tname = Hidden;\n\t\t};",
    );
    expect(() => scopeSigning(hidden, OPTS)).toThrow(/could not be parsed; refusing to edit/);
  });

  it("refuses a profile name that would need escaping", () => {
    expect(() => scopeSigning(project(), { ...OPTS, profile: 'Label "Leaf" App Store' })).toThrow(
      /would need escaping/,
    );
  });

  it("refuses a team id that is not ten characters", () => {
    expect(() => scopeSigning(project(), { ...OPTS, team: "TEAM12345" })).toThrow(/ten character/);
  });
});

describe("the old profile key and a prefix test target", () => {
  it("removes the old PROVISIONING_PROFILE key from another configuration", () => {
    const pkg = {
      ...PKG_RELEASE,
      extra: 'PROVISIONING_PROFILE = "old-profile-uuid";',
    };
    const result = scopeSigning(project([APP_DEBUG, APP_RELEASE, pkg]), OPTS);
    expect(configBlock(result.text, pkg.id)).not.toContain("PROVISIONING_PROFILE");
  });

  it("does not sign a test target whose bundle id starts with the app id", () => {
    const tests = {
      id: "CCCCCCCCCCCCCCCCCCCC0001",
      name: "Release",
      bundle: `${APP}.tests`,
      extra: 'PROVISIONING_PROFILE_SPECIFIER = "A Test Profile";',
    };
    const result = scopeSigning(project([APP_DEBUG, APP_RELEASE, tests]), OPTS);
    expect(result.signed.map((c) => c.id).sort()).toEqual([
      "AAAAAAAAAAAAAAAAAAAA0001",
      "AAAAAAAAAAAAAAAAAAAA0002",
    ]);
    expect(result.cleared.map((c) => c.id)).toContain(tests.id);
    expect(configBlock(result.text, tests.id)).not.toContain("PROVISIONING_PROFILE_SPECIFIER");
  });
});

describe("quoted conditional signing keys, the shape Xcode writes", () => {
  const QUOTED_IDENTITY = '"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Development";';

  it("removes and counts the one generated quoted sdk conditioned identity in an app block", () => {
    const app = { ...APP_RELEASE, extra: QUOTED_IDENTITY };
    const result = scopeSigning(project([APP_DEBUG, app, PKG_RELEASE]), OPTS);
    expect(result.generatedConditionalIdentityCleared).toBe(1);
    expect(result.text).not.toContain("CODE_SIGN_IDENTITY[sdk=");
    expect(configBlock(result.text, app.id)).toContain('CODE_SIGN_IDENTITY = "Apple Distribution";');
  });

  it("refuses the same quoted line in a foreign block and removes it at project level", () => {
    const pkg = { ...PKG_RELEASE, extra: QUOTED_IDENTITY };
    expect(() => scopeSigning(project([APP_DEBUG, APP_RELEASE, pkg]), OPTS)).toThrow(
      /conditional signing key CODE_SIGN_IDENTITY/,
    );
    const level = { ...PROJECT_RELEASE, extra: QUOTED_IDENTITY };
    const result = scopeSigning(project([APP_DEBUG, APP_RELEASE, level]), OPTS);
    expect(result.generatedConditionalIdentityCleared).toBe(1);
    expect(configBlock(result.text, level.id)).not.toContain("CODE_SIGN_IDENTITY");
  });

  it("refuses quoted conditional profile, team, style, and legacy keys", () => {
    const lines = [
      '"PROVISIONING_PROFILE_SPECIFIER[sdk=iphoneos*]" = "LabelLeaf App Store";',
      '"DEVELOPMENT_TEAM[sdk=iphoneos*]" = TEAM123456;',
      '"CODE_SIGN_STYLE[sdk=iphoneos*]" = Automatic;',
      '"PROVISIONING_PROFILE[sdk=iphoneos*]" = "old-profile-uuid";',
    ];
    for (const line of lines) {
      const pkg = { ...PKG_RELEASE, extra: line };
      expect(() => scopeSigning(project([APP_DEBUG, APP_RELEASE, pkg]), OPTS), line).toThrow(
        /conditional signing key/,
      );
    }
  });

  it("refuses more than one bracket condition, quoted and unquoted", () => {
    const lines = [
      '"CODE_SIGN_IDENTITY[sdk=iphoneos*][config=Release]" = "Apple Development";',
      'CODE_SIGN_IDENTITY[sdk=iphoneos*][config=Release] = "Apple Development";',
      '"DEVELOPMENT_TEAM[config=Release][sdk=iphoneos*][arch=arm64]" = TEAM123456;',
    ];
    for (const line of lines) {
      const app = { ...APP_RELEASE, extra: line };
      expect(() => scopeSigning(project([APP_DEBUG, app, PKG_RELEASE]), OPTS), line).toThrow(
        /conditional signing key/,
      );
    }
  });

  it("leaves a quoted non signing key alone, conditional and plain", () => {
    const app = {
      ...APP_RELEASE,
      extra: '"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;\n\t\t\t\t"SWIFT_VERSION" = 5.0;',
    };
    const result = scopeSigning(project([APP_DEBUG, app, PROJECT_RELEASE]), OPTS);
    const block = configBlock(result.text, app.id);
    expect(block).toContain('"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = arm64;');
    expect(block).toContain('"SWIFT_VERSION" = 5.0;');
    expect(result.signed.map((c) => c.name).sort()).toEqual(["Debug", "Release"]);
  });

  it("still passes the clean standard project with a project level block in it", () => {
    const result = scopeSigning(project([APP_DEBUG, APP_RELEASE, PKG_DEBUG, PKG_RELEASE, PROJECT_RELEASE]), OPTS);
    expect(result.signed.map((c) => c.name).sort()).toEqual(["Debug", "Release"]);
    expect(result.cleared.map((c) => c.id)).toContain(PROJECT_RELEASE.id);
    expect(result.legacyCleared).toBe(0);
  });
});

describe("duplicates fail closed in any block, current or legacy", () => {
  it("refuses a duplicate current key in a non app block and in a project level block", () => {
    const twice = "DEVELOPMENT_TEAM = TEAM123456;\n\t\t\t\tDEVELOPMENT_TEAM = OTHER12345;";
    const pkg = { ...PKG_RELEASE, extra: twice };
    expect(() => scopeSigning(project([APP_DEBUG, APP_RELEASE, pkg]), OPTS)).toThrow(
      /has DEVELOPMENT_TEAM more than once/,
    );
    const level = { ...PROJECT_RELEASE, extra: twice };
    expect(() => scopeSigning(project([APP_DEBUG, APP_RELEASE, level]), OPTS)).toThrow(
      /has DEVELOPMENT_TEAM more than once/,
    );
  });

  it("refuses a quoted plain key beside the same bare key as a duplicate", () => {
    const app = {
      ...APP_DEBUG,
      extra: '"CODE_SIGN_IDENTITY" = "Apple Development";\n\t\t\t\tCODE_SIGN_IDENTITY = "iPhone Developer";',
    };
    expect(() => scopeSigning(project([app, APP_RELEASE, PKG_RELEASE]), OPTS)).toThrow(
      /has CODE_SIGN_IDENTITY more than once/,
    );
  });

  it("refuses a duplicate legacy key in an app, a non app, and a project level block", () => {
    const twice = 'PROVISIONING_PROFILE = "old-one";\n\t\t\t\tPROVISIONING_PROFILE = "old-two";';
    const app = { ...APP_DEBUG, extra: twice };
    expect(() => scopeSigning(project([app, APP_RELEASE, PKG_RELEASE]), OPTS)).toThrow(
      /has PROVISIONING_PROFILE more than once/,
    );
    for (const base of [PKG_RELEASE, PROJECT_RELEASE]) {
      const block = { ...base, extra: twice };
      expect(() => scopeSigning(project([APP_DEBUG, APP_RELEASE, block]), OPTS), base.id).toThrow(
        /has PROVISIONING_PROFILE more than once/,
      );
    }
  });

  it("clears one plain legacy key the same way in every block, and counts it", () => {
    const legacy = 'PROVISIONING_PROFILE = "old-profile-uuid";';
    const result = scopeSigning(
      project([
        { ...APP_DEBUG, extra: legacy },
        APP_RELEASE,
        { ...PKG_RELEASE, extra: legacy },
        { ...PROJECT_RELEASE, extra: legacy },
      ]),
      OPTS,
    );
    expect(result.legacyCleared).toBe(3);
    for (const id of [APP_DEBUG.id, APP_RELEASE.id, PKG_RELEASE.id, PROJECT_RELEASE.id]) {
      expect(configBlock(result.text, id), id).not.toContain("PROVISIONING_PROFILE =");
    }
    expect(configBlock(result.text, APP_DEBUG.id)).toContain(
      'PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store";',
    );
    const report = signingReport("project.pbxproj", result, OPTS);
    expect(report).toContain("3 cleared in this run");
    expect(report).toContain("That clearing is not fail closed");
  });
});

describe("block shape fails closed", () => {
  it("refuses a duplicate block id instead of collapsing two blocks", () => {
    const twin = { ...PKG_RELEASE, id: APP_DEBUG.id };
    expect(() => scopeSigning(project([APP_DEBUG, APP_RELEASE, twin]), OPTS)).toThrow(
      /block id AAAAAAAAAAAAAAAAAAAA0001 appears more than once/,
    );
  });

  it("refuses an unterminated last block", () => {
    const text = project([APP_DEBUG, APP_RELEASE]).replace("\t\t};\n/* End", "/* End");
    expect(() => scopeSigning(text, OPTS)).toThrow(/is unterminated: it has no closing brace/);
  });

  it("never swallows the good block after an unterminated one", () => {
    const text = project().replace(
      "\t\t};\n\t\tAAAAAAAAAAAAAAAAAAAA0002",
      "\t\tAAAAAAAAAAAAAAAAAAAA0002",
    );
    expect(() => scopeSigning(text, OPTS)).toThrow(/is unterminated or carries a nested configuration block/);
  });

  it("refuses a nonstandard block closing line where it stands", () => {
    for (const closing of ["};", "\t\t} ;", "\t};", "\t\t}; /* Debug */"]) {
      const text = project().replace(
        "\t\t};\n\t\tAAAAAAAAAAAAAAAAAAAA0002",
        `${closing}\n\t\tAAAAAAAAAAAAAAAAAAAA0002`,
      );
      expect(() => scopeSigning(text, OPTS), JSON.stringify(closing)).toThrow(/nonstandard closing line/);
    }
  });

  it("refuses a nested configuration isa line inside a block", () => {
    const app = { ...APP_DEBUG, extra: "isa = XCBuildConfiguration;" };
    expect(() => scopeSigning(project([app, APP_RELEASE, PKG_RELEASE]), OPTS)).toThrow(
      /is unterminated or carries a nested configuration block/,
    );
  });
});

describe("the profile value is plain or refused", () => {
  it("refuses a semicolon, a brace, a quote, a newline, and comment markers", () => {
    const values = [
      "Label;Leaf",
      "Label{Leaf}",
      "Label}Leaf",
      'Label"Leaf"',
      "Label\nLeaf",
      "Label\tLeaf",
      "Label\\Leaf",
      "Label /* Leaf",
      "Label */ Leaf",
      "Label // Leaf",
    ];
    for (const profile of values) {
      expect(() => scopeSigning(project(), { ...OPTS, profile }), JSON.stringify(profile)).toThrow(
        /would need escaping/,
      );
    }
  });

  it("passes a plain profile and a ten character team, and refuses other teams", () => {
    const result = scopeSigning(project(), { ...OPTS, profile: "LabelLeaf App Store 2026", team: "ABCDE12345" });
    expect(configBlock(result.text, APP_DEBUG.id)).toContain(
      'PROVISIONING_PROFILE_SPECIFIER = "LabelLeaf App Store 2026";',
    );
    expect(configBlock(result.text, APP_DEBUG.id)).toContain("DEVELOPMENT_TEAM = ABCDE12345;");
    for (const team of ["TEAM12345", "TEAM1234567", "TEAM-12345", "TEAM 12345"]) {
      expect(() => scopeSigning(project(), { ...OPTS, team }), team).toThrow(/ten character/);
    }
  });
});

describe("trailing comments, repeated sections, and duplicate identity fail closed", () => {
  it("refuses a quoted conditional key with a trailing block comment after the semicolon", () => {
    // A simulator condition, so the trailing comment is the visibility point and the one
    // generated sdk=iphoneos* identity is not the marker.
    const bad = { ...APP_DEBUG, extra: '"CODE_SIGN_IDENTITY[sdk=iphonesimulator*]" = "Apple Development"; /* x */' };
    expect(() => scopeSigning(project([bad, APP_RELEASE, PKG_RELEASE]), OPTS)).toThrow(/conditional signing key/);
  });

  it("refuses an invisible duplicate: a plain identity plus one carrying a trailing comment", () => {
    const bad = {
      ...PKG_RELEASE,
      extra: 'CODE_SIGN_IDENTITY = "Apple Development";\n\t\t\t\tCODE_SIGN_IDENTITY = "Other"; /* keep */',
    };
    expect(() => scopeSigning(project([APP_DEBUG, APP_RELEASE, bad]), OPTS)).toThrow(/more than once/);
  });

  it("parses and clears one plain non app key with a trailing comment, so comments alone do not refuse", () => {
    const ok = { ...PKG_RELEASE, extra: 'CODE_SIGN_IDENTITY = "Apple Development"; /* x */' };
    const result = scopeSigning(project([APP_DEBUG, APP_RELEASE, ok]), OPTS);
    expect(configBlock(result.text, PKG_RELEASE.id)).not.toContain("CODE_SIGN_IDENTITY");
  });

  it("refuses a guarded looking line the parser cannot parse", () => {
    const bad = { ...APP_DEBUG, extra: "CODE_SIGN_IDENTITY = \"Apple Development\"" };
    expect(() => scopeSigning(project([bad, APP_RELEASE, PKG_RELEASE]), OPTS)).toThrow(/cannot parse/);
  });

  it("refuses a second XCBuildConfiguration section and a block outside the section", () => {
    const second = `${project()}\n/* Begin XCBuildConfiguration section */\n/* End XCBuildConfiguration section */\n`;
    expect(() => scopeSigning(second, OPTS)).toThrow(/not exactly one section/);
    const outside = `${project()}\t\t\tisa = XCBuildConfiguration;\n`;
    expect(() => scopeSigning(outside, OPTS)).toThrow(/outside the one/);
  });

  it("refuses duplicate bundle id lines, even when the second is the app", () => {
    const bad = { ...PKG_RELEASE, extra: `PRODUCT_BUNDLE_IDENTIFIER = "${APP}";` };
    // PKG_RELEASE already carries its own bundle id line, so this block holds two.
    expect(() => scopeSigning(project([APP_DEBUG, APP_RELEASE, bad]), OPTS)).toThrow(
      /PRODUCT_BUNDLE_IDENTIFIER more than once/,
    );
  });

  it("refuses a duplicate configuration name and a conditional bundle id", () => {
    const dupName = project().replace("name = Debug;", "name = Debug;\n\t\t\tname = Release;");
    expect(() => scopeSigning(dupName, OPTS)).toThrow(/name more than once/);
    const bad = { ...APP_DEBUG, extra: '"PRODUCT_BUNDLE_IDENTIFIER[sdk=iphoneos*]" = "com.example.other";' };
    expect(() => scopeSigning(project([bad, APP_RELEASE, PKG_RELEASE]), OPTS)).toThrow(/conditional/);
  });

  it("refuses CODE_SIGNING_ALLOWED or REQUIRED off on an app configuration, allows YES and non app NO", () => {
    for (const key of ["CODE_SIGNING_ALLOWED", "CODE_SIGNING_REQUIRED"]) {
      const bad = { ...APP_DEBUG, extra: `${key} = NO;` };
      expect(() => scopeSigning(project([bad, APP_RELEASE, PKG_RELEASE]), OPTS), key).toThrow(/fight the manual signing/);
    }
    const ok = { ...APP_DEBUG, extra: "CODE_SIGNING_ALLOWED = YES;" };
    const pkg = { ...PKG_RELEASE, extra: "CODE_SIGNING_ALLOWED = NO;" };
    expect(scopeSigning(project([ok, APP_RELEASE, pkg]), OPTS).signed).toHaveLength(2);
  });

  it("refuses build setting variable syntax in the profile", () => {
    for (const profile of ["$(PRODUCT_NAME) App Store", "${PRODUCT_NAME} App Store", "$PRODUCT_NAME"]) {
      expect(() => scopeSigning(project(), { ...OPTS, profile }), profile).toThrow(/would need escaping/);
    }
  });
});
