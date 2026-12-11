import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildLabelPdf } from "./sheet";
import { previewFace } from "./preview";
import { TEMPLATES } from "../core/templates";
import { LINE1_FONT_PT } from "../core/templates";
import { duplicateEntry, entryFromTyped } from "../queue/queue";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

describe("preview uses the PDF layout", () => {
  for (const id of ["avery8257", "avery5160"] as const) {
    it(`${id}: same size, same centering as the printed page, short and long names`, async () => {
      for (const line1 of ["Hoya", "Hoya carnosa", "Hoya archboldiana pubicalyx cf."]) {
        const face = await previewFace(id, { line1, line2: "'Krimson Queen'" });
        expect(face).not.toBeNull();
        const built = await buildLabelPdf({ template: TEMPLATES[id], offsets: { xIn: 0, yIn: 0 }, items: [{ line1, line2: "'Krimson Queen'" }], startSlot: 1 });
        const doc = await getDocument({ data: new Uint8Array(built.bytes), useSystemFonts: false }).promise;
        const tc = await (await doc.getPage(1)).getTextContent();
        const printed = tc.items.find((i: any) => i.str === line1) as any;
        const op = face!.ops.find((o) => o.text === line1)!;
        // The preview type size is the printed type size, to the hundredth of a point.
        expect(op.size).toBeCloseTo(Math.abs(printed.transform[0]), 2);
        // Centered across the label: the text center sits at the middle of the cell.
        const center = op.x + printed.width / 2;
        expect(Math.abs(center - face!.widthPt / 2)).toBeLessThan(1.5);
      }
    });
  }
  it("the printed type is large enough to use the label", async () => {
    expect(LINE1_FONT_PT.lg).toBeGreaterThanOrEqual(12);
    const face = await previewFace("avery5160", { line1: "Hoya", line2: "" });
    expect(face!.ops[0].size).toBeGreaterThan(11);
  });
  it("a short and a long name keep the same rule: long ones shrink, never past the minimum", async () => {
    const short = await previewFace("avery8257", { line1: "Hoya", line2: "" });
    const long = await previewFace("avery8257", { line1: "Hoya megalocephalus ".repeat(3).trim(), line2: "" });
    expect(long!.ops[0].size).toBeLessThan(short!.ops[0].size);
    expect(long!.ops[0].size).toBeGreaterThanOrEqual(5);
  });
  it("carries the character warning so the preview can show it", async () => {
    const f = await previewFace("avery8257", { line1: "Hoya Ωmega", line2: "" });
    expect(f!.warnings.map((w) => w.kind)).toContain("characters");
  });
});

describe("duplicate", () => {
  it("copies a label right after it with a new id, and never repeats a cutting mark", () => {
    const a = entryFromTyped("Hoya carnosa", { line1: "Hoya carnosa", line2: "" }, "a");
    const q = [a, { ...a, id: "c", kind: "cutting" as const, mark: "C01", parentId: "a", motherCode: "M01", madeOn: "2026-12-11" }];
    const d1 = duplicateEntry(q, "a", "x");
    expect(d1.map((e) => e.id)).toEqual(["a", "x", "c"]);
    const d2 = duplicateEntry(q, "c", "y");
    expect(d2[2]).toMatchObject({ id: "y", kind: "plant" });
    expect(d2[2].mark).toBeUndefined();
    expect(d2[2].motherCode).toBeUndefined();
  });
});

describe("screen seams", () => {
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  it("the queue shows both warning kinds and the print screen shows the run warnings", () => {
    const idx = src("../app/index.tsx");
    expect(idx).toContain(`at("too_long")`);
    expect(idx).toContain('at("characters")');
    const pr = src("../app/print.tsx");
    expect(pr).toContain("COPY.print.charsRun");
    expect(pr).toContain("COPY.print.tooLongRun");
  });
  it("print what fits and quantity are on the print screen", () => {
    const pr = src("../app/print.tsx");
    expect(pr).toContain("COPY.print.fitFirst");
    expect(pr).toContain("COPY.print.quantity");
  });
  it("the reorder grip has accessibility actions", () => {
    expect(src("../ui/DragHandle.tsx")).toContain("accessibilityActions");
  });
});

import { fitProblems } from "./preview";
import { preflightLabels } from "./sheet";

describe("fit cache", () => {
  it("gives the same answer as building the whole PDF, and repeats from the cache", async () => {
    const items = [
      { line1: "Hoya carnosa", line2: "" },
      { line1: "Hoya Ωmega", line2: "" },
      { line1: "Hoya " + "megalocephalus".repeat(6), line2: "" },
    ];
    const fast = await fitProblems("avery5160", items);
    const slow = await preflightLabels({ template: TEMPLATES.avery5160, offsets: { xIn: 0, yIn: 0 }, items, startSlot: 1 });
    expect(fast.map((k) => k.length)).toEqual([0, 1, 1]);
    for (const w of slow) expect(fast[w.slot - 1]).toContain(w.kind);
    expect(await fitProblems("avery5160", items)).toEqual(fast);
  });
});
