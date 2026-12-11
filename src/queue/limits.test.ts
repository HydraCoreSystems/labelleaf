import { describe, expect, it } from "vitest";
import { CSV_BOM, MAX_RUN, addCuttingRun, entryFromTyped, initialCuttingRun, neutralizeFormula, queueToCsv, type QueueEntry } from "./queue";

const plant = (id: string, line1: string): QueueEntry => entryFromTyped(line1, { line1, line2: "" }, id);

describe("the cuttings screen start", () => {
  it("offers five when there is room", () => {
    expect(initialCuttingRun(1)).toEqual({ start: 1, count: 5, full: false });
  });
  it("at C96 offers four, which the add then accepts", () => {
    const r = initialCuttingRun(96);
    expect(r).toEqual({ start: 96, count: 4, full: false });
    const q = addCuttingRun([plant("p", "Hoya carnosa")], { parentId: "p", count: r.count, startSeq: r.start });
    expect(q.filter((e) => e.kind === "cutting").map((e) => e.mark)).toEqual(["C96", "C97", "C98", "C99"]);
  });
  it("at C99 offers one, and past C99 says it is full", () => {
    expect(initialCuttingRun(99)).toEqual({ start: 99, count: 1, full: false });
    expect(initialCuttingRun(100)).toEqual({ start: 99, count: 1, full: true });
    expect(MAX_RUN).toBe(99);
  });
  it("never offers a start below C01", () => {
    expect(initialCuttingRun(0).start).toBe(1);
    expect(initialCuttingRun(NaN).start).toBe(1);
  });
});

describe("spreadsheet export", () => {
  it("neutralizes cells that start like a formula", () => {
    for (const bad of ["=1+1", "+cmd", "-5", "@SUM(A1)", "\tx", "\rx"]) expect(neutralizeFormula(bad)).toBe(`'${bad}`);
    expect(neutralizeFormula("Hoya carnosa")).toBe("Hoya carnosa");
    expect(neutralizeFormula("C08")).toBe("C08");
  });
  it("applies to every typed field of the file", () => {
    const csv = queueToCsv([{ ...plant("a", "=HYPERLINK(\"x\")"), typed: "@evil", line2: "+1" }]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'@evil");
    expect(csv).toContain("'+1");
    expect(csv).not.toMatch(/(^|,)=HYPERLINK/);
  });
  it("keeps accents and quotes intact, and the file starts with the mark Excel needs", () => {
    const csv = queueToCsv([plant("a", "Hoya 'Café Éclair'")]);
    expect(csv).toContain("Café Éclair");
    expect(CSV_BOM).toBe("﻿");
    expect(Buffer.from(CSV_BOM + csv, "utf8").subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
  });
});
