import { describe, expect, it, vi } from "vitest";
import { judgeDeviceFamily, parsePlistBuddyArray } from "../../scripts/ios-device-family";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, IPHONE ONLY. UIDeviceFamily is a plist array, and PlistBuddy prints an array as
// three lines for one element. Counting nonempty lines therefore always misses. These tests use hand
// made fixtures in PlistBuddy print shape: iPhone only passes, universal fails, integers only are
// accepted, and a missing key fails closed. A real built plist print stays a residual.

/** What `PlistBuddy -c "Print UIDeviceFamily"` writes for an iPhone only app. */
const IPHONE_ONLY = "Array {\n\t1\n}\n";
/** The same for a universal app. */
const UNIVERSAL = "Array {\n\t1\n\t2\n}\n";

describe("the device family is read as an array, not a line count", () => {
  it("shows why a line count was wrong: one element still prints three lines", () => {
    expect(IPHONE_ONLY.split("\n").filter((line) => line.trim().length > 0)).toHaveLength(3);
    expect(parsePlistBuddyArray(IPHONE_ONLY)).toEqual(["1"]);
  });

  it("passes an iPhone only app", () => {
    expect(judgeDeviceFamily(parsePlistBuddyArray(IPHONE_ONLY))).toEqual([]);
  });

  it("fails a universal app on its exact element list", () => {
    const problems = judgeDeviceFamily(parsePlistBuddyArray(UNIVERSAL));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("UIDeviceFamily is [1, 2], not [1]");
    expect(problems[0]).toContain("iPhone only");
  });

  it("fails a family list that is not exactly one element", () => {
    expect(judgeDeviceFamily(["2"])).not.toEqual([]);
    expect(judgeDeviceFamily(["1", "1"])).not.toEqual([]);
  });

  it("refuses a quoted string element instead of unquoting it into an integer", () => {
    expect(() => parsePlistBuddyArray('Array {\n\t"1"\n}\n')).toThrow(/not a plain integer/);
  });

  it("refuses a float, a word, a boolean, and a padded number element", () => {
    for (const element of ["1.0", "one", "true", "01", "+1", "1e0"]) {
      expect(() => parsePlistBuddyArray(`Array {\n\t${element}\n}\n`), element).toThrow(
        /not a plain integer/,
      );
    }
  });

  it("refuses a non integer hiding beside a good integer", () => {
    expect(() => parsePlistBuddyArray('Array {\n\t1\n\t"2"\n}\n')).toThrow(/not a plain integer/);
  });
});

describe("a missing or unreadable family fails closed", () => {
  it("refuses the PlistBuddy error text for a missing key", () => {
    expect(() => parsePlistBuddyArray('Print: Entry, ":UIDeviceFamily", Does Not Exist\n')).toThrow(
      /not a PlistBuddy array print/,
    );
  });

  it("refuses empty output", () => {
    expect(() => parsePlistBuddyArray("")).toThrow(/not a PlistBuddy array print/);
  });

  it("refuses an empty array", () => {
    expect(() => parsePlistBuddyArray("Array {\n}\n")).toThrow(/empty array/);
  });

  it("refuses a bare value with no array wrapper", () => {
    expect(() => parsePlistBuddyArray("1\n")).toThrow(/not a PlistBuddy array print/);
  });
});
