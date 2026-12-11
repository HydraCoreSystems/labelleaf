import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COPY, printSizeParts } from "./copy";

const text = (parts: readonly (readonly [string, boolean])[]) => parts.map((p) => p[0]).join("");
const src = (p: string) => readFileSync(new URL(`../app/${p}`, import.meta.url), "utf8");

describe("print size instruction matches the print window", () => {
  it("Android never names Actual Size, a control its window is not known to show", () => {
    const words = text(printSizeParts("android"));
    expect(words).not.toMatch(/actual size/i);
    expect(words).toMatch(/Letter/);
    expect(words).toMatch(/If your print window offers/);
  });
  it("iPhone keeps its Actual Size instruction", () => {
    expect(text(printSizeParts("ios"))).toMatch(/Actual Size/);
  });
});

describe("the empty screen", () => {
  const empty = COPY.queue.empty(16);
  it("names both sheets, the free count, and the printer need", () => {
    expect(empty).toMatch(/Avery 8257/);
    expect(empty).toMatch(/Avery 5160/);
    expect(empty).toMatch(/first 30 labels you print are free/);
    expect(empty).toMatch(/printer/);
  });
  it("states the Kew boundary", () => {
    expect(empty).toMatch(/Kew for 16 plant groups/);
    expect(empty).toMatch(/stays exactly as you type it/);
  });
});

describe("calibration comes before the first real sheet", () => {
  const print = src("print.tsx");
  it("an unchecked sheet makes Check alignment the main action and demotes Print", () => {
    expect(print).toContain("const checked = state.offsets[template.id] !== undefined");
    expect(print).toContain('kind={checked ? "primary" : "secondary"}');
    expect(print).toContain("COPY.print.calibrateFirstButton");
  });
  it("the calibrate screen can mark a sheet as checked without moving anything", () => {
    expect(src("calibrate.tsx")).toContain("setOffsets(template.id, offsets)");
  });
});

describe("the add screen keeps Keep exactly as typed above the keyboard", () => {
  it("uses keyboard avoiding padding on Android", () => {
    expect(src("add.tsx")).toContain('behavior={Platform.OS === "android" ? "padding" : undefined}');
  });
});
