import { describe, expect, it, vi } from "vitest";
import { MIN_BUNDLE_BYTES, findForbidden, judgeBundles, parseUnzipListing } from "../../scripts/ipa-bundle-gate";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, EMBEDDED BUNDLE GATE. These tests run the same rule the workflows run on a finished
// app: exactly one bundle named file in any letter case, main.jsbundle at the app root, at or above a size
// only floor, with no store hook literal in its bytes. Size only means size only: no test here proves
// bundle content, no Hermes magic is asserted, and a literal scan is not Hermes proof. A release with
// no bundle launches to a blank screen, and two bundles can ship the wrong one.

const OK = MIN_BUNDLE_BYTES + 900_000;
/** The plist and executable that bind the bundle to the one LabelLeaf app. */
const APP = [
  { name: "Payload/LabelLeaf.app/Info.plist", size: 2_500 },
  { name: "Payload/LabelLeaf.app/LabelLeaf", size: 50_000 },
];

describe("one bundle at or above the size only floor passes", () => {
  it("accepts a single main.jsbundle inside the app", () => {
    const result = judgeBundles([{ name: "Payload/LabelLeaf.app/main.jsbundle", size: OK }, ...APP]);
    expect(result.problems).toEqual([]);
    expect(result.bundles).toEqual([{ name: "main.jsbundle", size: OK }]);
  });

  it("accepts the same path from a built simulator app", () => {
    const result = judgeBundles([
      { name: "main.jsbundle", size: OK },
      { name: "Info.plist", size: 2_500 },
      { name: "LabelLeaf", size: 50_000 },
    ]);
    expect(result.problems).toEqual([]);
  });
});

describe("anything else fails", () => {
  it("fails with no bundle at all", () => {
    const result = judgeBundles([{ name: "Payload/LabelLeaf.app/Info.plist", size: 2_500 }]);
    expect(result.problems[0]).toMatch(/expected exactly one embedded JavaScript bundle, found 0/);
  });

  it("fails with two bundles, because the wrong one can be picked up", () => {
    const result = judgeBundles([
      { name: "Payload/LabelLeaf.app/main.jsbundle", size: OK },
      { name: "Payload/LabelLeaf.app/stale.jsbundle", size: OK },
    ]);
    expect(result.problems[0]).toMatch(/found 2/);
    expect(result.problems).toContain(`  bundle: stale.jsbundle (${OK} bytes)`);
  });

  it("fails when the only bundle is not main.jsbundle at the root", () => {
    const result = judgeBundles([{ name: "Payload/LabelLeaf.app/assets/deep.jsbundle", size: OK }]);
    expect(result.problems).toContain("the only bundle is assets/deep.jsbundle, not the app's main.jsbundle");
  });

  it("fails on a placeholder bundle below the size floor", () => {
    const result = judgeBundles([{ name: "Payload/LabelLeaf.app/main.jsbundle", size: 412 }]);
    expect(result.problems[0]).toMatch(/below the 100000 byte floor/);
  });

  it("counts a loose bundle beside the app inside Payload", () => {
    const result = judgeBundles([
      { name: "Payload/LabelLeaf.app/main.jsbundle", size: OK },
      { name: "Payload/stale.jsbundle", size: OK },
    ]);
    expect(result.problems[0]).toMatch(/expected exactly one embedded JavaScript bundle, found 2/);
    expect(result.problems).toContain(`  bundle: Payload/stale.jsbundle (${OK} bytes)`);
  });

  it("ignores a non bundle outside Payload, such as a SwiftSupport dylib", () => {
    const result = judgeBundles([
      { name: "Payload/LabelLeaf.app/main.jsbundle", size: OK },
      { name: "SwiftSupport/iphoneos/libswiftCore.dylib", size: 12_000 },
      ...APP,
    ]);
    expect(result.problems).toEqual([]);
  });
});

describe("the store test hook must not ship", () => {
  it("finds the hook inside a bundle", () => {
    expect(findForbidden(Buffer.from("var a=1;injectStoreLibrary(store);"))).toEqual(["injectStoreLibrary"]);
  });

  it("finds nothing in a clean bundle", () => {
    expect(findForbidden(Buffer.from("var a=1;store.getProducts(ids);"))).toEqual([]);
  });
});

describe("bundles anywhere in the archive count, in any letter case", () => {
  it("fails on a real loose bundle outside Payload, at the archive root", () => {
    const result = judgeBundles([
      { name: "Payload/LabelLeaf.app/main.jsbundle", size: OK },
      { name: "stale.jsbundle", size: OK },
    ]);
    expect(result.problems[0]).toMatch(/expected exactly one embedded JavaScript bundle, found 2/);
    expect(result.problems).toContain(`  bundle: stale.jsbundle (${OK} bytes)`);
  });

  it("fails on a bundle outside Payload in another folder", () => {
    const result = judgeBundles([
      { name: "Payload/LabelLeaf.app/main.jsbundle", size: OK },
      { name: "SwiftSupport/stale.jsbundle", size: OK },
      { name: "SwiftSupport/iphoneos/libswiftCore.dylib", size: 12_000 },
    ]);
    expect(result.problems[0]).toMatch(/found 2/);
    expect(result.problems).toContain(`  bundle: SwiftSupport/stale.jsbundle (${OK} bytes)`);
  });

  it("counts an uppercase extension beside the real name", () => {
    const result = judgeBundles([
      { name: "Payload/LabelLeaf.app/main.jsbundle", size: OK },
      { name: "Payload/LabelLeaf.app/stale.JSBUNDLE", size: OK },
    ]);
    expect(result.problems[0]).toMatch(/found 2/);
  });

  it("refuses an uppercase extension as the only bundle, since the name is exact", () => {
    const result = judgeBundles([{ name: "Payload/LabelLeaf.app/main.JSBUNDLE", size: OK }]);
    expect(result.problems).toContain("the only bundle is main.JSBUNDLE, not the app's main.jsbundle");
  });

  it("fails on a second bundle deep in the app", () => {
    const result = judgeBundles([
      { name: "Payload/LabelLeaf.app/main.jsbundle", size: OK },
      { name: "Payload/LabelLeaf.app/assets/nested/deep.jsbundle", size: OK },
    ]);
    expect(result.problems[0]).toMatch(/found 2/);
    expect(result.problems).toContain(`  bundle: assets/nested/deep.jsbundle (${OK} bytes)`);
  });

  it("fails on a wrong name at the root and on a zero byte main bundle", () => {
    expect(judgeBundles([{ name: "Payload/LabelLeaf.app/stale.jsbundle", size: OK }]).problems).toContain(
      "the only bundle is stale.jsbundle, not the app's main.jsbundle",
    );
    expect(judgeBundles([{ name: "Payload/LabelLeaf.app/main.jsbundle", size: 0 }]).problems[0]).toMatch(
      /below the 100000 byte floor/,
    );
  });

  it("is size only at or above the floor, exactly at it included, and says so instead of checking content", () => {
    // No bytes reach this rule at all. Exactly 100,000 bytes of anything named main.jsbundle clears it, which
    // is the named residual: real bundle content is unproved until a real bundle exists to read.
    const result = judgeBundles([{ name: "Payload/LabelLeaf.app/main.jsbundle", size: MIN_BUNDLE_BYTES }, ...APP]);
    expect(result.problems).toEqual([]);
    expect(
      judgeBundles([{ name: "Payload/LabelLeaf.app/main.jsbundle", size: 412 }]).problems[0],
    ).toContain("size only");
  });
});

describe("the unzip listing is parsed strictly or refused", () => {
  const NAMES = "Payload/LabelLeaf.app/main.jsbundle\nPayload/LabelLeaf.app/Info.plist\n";
  const LISTING = [
    "Archive:  LabelLeaf.ipa",
    "  Length      Date    Time    Name",
    "---------  ---------- -----   ----",
    "  1000000  2026-12-14 18:00   Payload/LabelLeaf.app/main.jsbundle",
    "     2500  2026-12-14 18:00   Payload/LabelLeaf.app/Info.plist",
    "---------                     -------",
    "  1002500                     2 files",
    "",
  ].join("\n");

  it("reads a hand made listing in unzip shape into exact entries", () => {
    expect(parseUnzipListing(NAMES, LISTING)).toEqual([
      { name: "Payload/LabelLeaf.app/main.jsbundle", size: 1_000_000 },
      { name: "Payload/LabelLeaf.app/Info.plist", size: 2_500 },
    ]);
  });

  it("keeps a name holding spaces whole", () => {
    const names = NAMES.replace("Info.plist", "My File.txt");
    const listing = LISTING.replace("Info.plist", "My File.txt");
    expect(parseUnzipListing(names, listing)[1].name).toBe("Payload/LabelLeaf.app/My File.txt");
  });

  it("refuses a malformed entry line and a line with no plain date", () => {
    expect(() => parseUnzipListing(NAMES, LISTING.replace("1000000", "big"))).toThrow(/malformed/);
    expect(() => parseUnzipListing(NAMES, LISTING.replace("2026-12-14", "someday"))).toThrow(
      /no plain date and time/,
    );
    expect(() => parseUnzipListing(NAMES, LISTING.replace("Length", "Size"))).toThrow(/header/);
  });

  it("refuses a truncated listing, with or without its last newline", () => {
    const noTotal = LISTING.split("\n").slice(0, 6).join("\n") + "\n";
    expect(() => parseUnzipListing(NAMES, noTotal)).toThrow(/truncated/);
    expect(() => parseUnzipListing(NAMES, LISTING.slice(0, -1))).toThrow(/may be truncated/);
    expect(() => parseUnzipListing(NAMES.slice(0, -1), LISTING)).toThrow(/may be truncated/);
    expect(() => parseUnzipListing(NAMES, "Archive:  LabelLeaf.ipa\n")).toThrow(/truncated/);
  });

  it("refuses an ambiguous listing: duplicates, disagreement, and totals that lie", () => {
    const dupNames = "Payload/LabelLeaf.app/main.jsbundle\nPayload/LabelLeaf.app/main.jsbundle\n";
    expect(() => parseUnzipListing(dupNames, LISTING)).toThrow(/duplicate name/);
    expect(() => parseUnzipListing(NAMES.replace("Info.plist", "Other.plist"), LISTING)).toThrow(/disagree/);
    expect(() => parseUnzipListing(NAMES, LISTING.replace("2 files", "3 files"))).toThrow(/file count/);
    expect(() => parseUnzipListing(NAMES, LISTING.replace("1002500", "1002501"))).toThrow(/byte count/);
    expect(() => parseUnzipListing(NAMES, LISTING.replace("\n     2500", "\n\n     2500"))).toThrow(/blank line/);
  });
});
