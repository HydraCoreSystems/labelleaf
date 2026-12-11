import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KEW } from "../data";
import { MAX_NAME_LENGTH } from "../core/types";
import { checkName } from "./check";
import { checkAgainstKew, MAX_TYPO_WORD } from "./kew";
import { editDistance } from "./text";

const ms = (f: () => void) => {
  const t = performance.now();
  f();
  return performance.now() - t;
};

describe("a long paste", () => {
  const huge = "Hoya " + "carnosa ".repeat(40_000); // about 320 thousand characters

  it("is cut to the name length before any checking, and finishes fast", () => {
    let result!: ReturnType<typeof checkName>;
    const took = ms(() => (result = checkName(huge, { kew: KEW })));
    expect(took).toBeLessThan(250);
    expect(result.asTyped.line1.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
  });

  it("one very long word costs almost nothing, with or without Kew data", () => {
    const word = "Hoya " + "a".repeat(200_000);
    expect(ms(() => checkName(word, { kew: KEW }))).toBeLessThan(250);
    expect(ms(() => checkAgainstKew(KEW, { genus: "Hoya", species: "a".repeat(200_000), qualifier: "", cultivar: "", name_type: "Cultivar", hybrid: false }))).toBeLessThan(250);
  });

  it("a thousand pastes in a row stay quick", () => {
    expect(ms(() => { for (let i = 0; i < 1000; i++) checkName(`Hoya carnosa krimson queen ${i}`, { kew: KEW }); })).toBeLessThan(3000);
  });
});

describe("typo distance", () => {
  it("is skipped when the word lengths cannot pass, and still finds real typos", () => {
    expect(editDistance("carnosa", "carnoza", 2)).toBe(1);
    expect(editDistance("short", "averyveryverylongword", 2)).toBe(3); // limit + 1, it gave up
    expect(editDistance("carnosa", "carnosa", 0)).toBe(0);
    const typo = checkName("hoya carnoza", { kew: KEW });
    expect(typo.offers.some((o) => /carnosa/.test(o.line1))).toBe(true);
  });

  it("never searches near matches for a word longer than any species name", () => {
    expect(MAX_TYPO_WORD).toBe(40);
    const r = checkAgainstKew(KEW, { genus: "Hoya", species: "x".repeat(41), qualifier: "", cultivar: "", name_type: "Cultivar", hybrid: false });
    expect(r.kind).toBe("unlisted");
  });
});

describe("the add screen", () => {
  const add = readFileSync(new URL("../app/add.tsx", import.meta.url), "utf8");
  it("caps the field, and waits for a pause before checking while the preview follows at once", () => {
    expect(add).toContain("maxLength={MAX_NAME_LENGTH}");
    expect(add).toContain("setTimeout(() => setSettled(typed), CHECK_DELAY_MS)");
    expect(add).toContain("const asTyped = useMemo(() => splitAsTyped(typed), [typed])");
    expect(add).toContain("settled === typed ? result.offers : []");
  });
});
