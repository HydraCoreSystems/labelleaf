import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// APPLE SOURCE READINESS. This is preparation only. Nothing here builds, signs or uploads. The iOS build
// number stays fail closed: the desk has not read App Store Connect, so no test and no script may pass the
// build number on its own. The desk reads App Store Connect, then runs scripts/ios-source-verify.sh with
// that number.

const ROOT = join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(join(ROOT, ...p), "utf8");
const app = JSON.parse(read("app.json")).expo;

describe("the iOS config in app.json", () => {
  it("names the Apple bundle id and version 1.1.0", () => {
    expect(app.ios.bundleIdentifier).toBe("com.gatheringmoss.labelleaf");
    expect(app.version).toBe("1.1.0");
    expect(app.slug).toBe("labelleaf");
  });

  it("keeps a numeric build number that is not bumped without App Store Connect", () => {
    // Build 2 was built, failed its IPA audit on iPhone print copies, and was never uploaded.
    // Build 3 keeps the repaired build from sharing a number with that exact IPA.
    expect(app.ios.buildNumber).toBe("3");
    expect(/^\d+$/.test(app.ios.buildNumber)).toBe(true);
  });

  it("declares no exempt encryption and no tablet layout", () => {
    expect(app.ios.infoPlist.ITSAppUsesNonExemptEncryption).toBe(false);
    expect(app.ios.supportsTablet).toBe(false);
  });
});

describe("the iOS workflow and the source checks", () => {
  const workflow = read(".github", "workflows", "ios-build.yml");

  it("builds only when a person starts it, with upload off by default", () => {
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toMatch(/upload:\n\s+description:[\s\S]*?default: false/);
    expect(workflow).toContain("xcode-27");
  });

  it("keeps the Xcode 27 gate, the build number match gate, and the symbol gate", () => {
    expect(workflow).toContain("expo-modules-jsi needs Xcode 27 or newer");
    expect(workflow).toContain("does not match ios.buildNumber");
    expect(workflow).toContain("check_ipa_symbols.py");
    expect(existsSync(join(ROOT, "scripts", "check_ipa_symbols.py"))).toBe(true);
  });

  it("has a source check script that fails closed until the desk reads App Store Connect", () => {
    const script = read("scripts", "ios-source-verify.sh");
    expect(script).toContain("FAIL CLOSED");
    expect(script).toContain("App Store Connect");
    expect(script).toMatch(/exit 3/);
    // The rule: the configured build number must be greater than the one already on the store.
    expect(script).toContain('-gt "$ASC_BUILD"');
  });

  it("has a readiness report that says what only Apple can prove", () => {
    const doc = read("docs", "ios-source-readiness.md");
    expect(doc).toContain("fail closed");
    expect(doc).toContain("App Store Connect");
    expect(doc).toContain("Not proved by this report");
  });
});

describe("no typed store price reaches the Apple build", () => {
  it("keeps the price patterns out of all source", () => {
    const files = ["src/core/entitlement.ts", "src/app/paywall.tsx", "src/ui/copy.ts", "src/ui/PlanCard.tsx"];
    for (const f of files) expect(read(f)).not.toMatch(/\$\s?\d/);
  });
});
