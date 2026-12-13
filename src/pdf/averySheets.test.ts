import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildLabelPdf, type LabelContent } from "./sheet";
import { TEMPLATES } from "../core/templates";
import { planRun } from "../picker/slots";

// AVERY SHEET GEOMETRY IN REAL WORLD UNITS. The PDF is built by the app's own builder, then read back
// with pdf.js, a separate parser. Every expected number below is typed here by hand from the published
// Avery table, in inches, and is never read from the builder's helpers. That way a changed layout
// number in templates.ts fails this file instead of hiding inside it.
//
// This proves geometry on paper: page size, cell size, cell pitch, margins, and that all 30 label cells
// land where the table says. It does not prove ink on a real sheet on a real printer.

const IN = 72; // points per inch, fixed by PostScript and PDF

interface Published {
  name: string;
  marginLeft: number;
  marginTop: number;
  cellW: number;
  cellH: number;
  pitchX: number;
  pitchY: number;
}

// Published Avery layout, in inches. 8257 is the same sheet as Avery 6870.
const PUBLISHED: Record<"avery8257" | "avery5160", Published> = {
  avery8257: { name: "Avery 8257", marginLeft: 0.375, marginTop: 0.625, cellW: 2.25, cellH: 0.75, pitchX: 2.75, pitchY: 1 },
  avery5160: { name: "Avery 5160", marginLeft: 0.1875, marginTop: 0.5, cellW: 2.625, cellH: 1, pitchX: 2.75, pitchY: 1 },
};

const COLUMNS = 3;
const ROWS = 10;
const SLOTS = COLUMNS * ROWS;

/** The published cell for one 1 based slot, in inches from the top left of the sheet. */
function publishedCell(sheet: Published, slot: number) {
  const col = (slot - 1) % COLUMNS;
  const row = Math.floor((slot - 1) / COLUMNS);
  return {
    left: sheet.marginLeft + col * sheet.pitchX,
    top: sheet.marginTop + row * sheet.pitchY,
    right: sheet.marginLeft + col * sheet.pitchX + sheet.cellW,
    bottom: sheet.marginTop + row * sheet.pitchY + sheet.cellH,
  };
}

interface Page {
  widthIn: number;
  heightIn: number;
  items: { str: string; xIn: number; rightIn: number; baselineInFromTop: number; sizePt: number }[];
}

/** Reads the built PDF back and converts every text position to inches from the top left of the page. */
async function readInches(bytes: Uint8Array): Promise<Page[]> {
  const doc = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }).promise;
  const pages: Page[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const h = vp.height;
    const tc = await page.getTextContent();
    const items = tc.items
      .filter((i: any) => typeof i.str === "string" && i.str.trim() !== "")
      .map((i: any) => ({
        str: i.str as string,
        xIn: i.transform[4] / IN,
        rightIn: (i.transform[4] + i.width) / IN,
        baselineInFromTop: (h - i.transform[5]) / IN,
        sizePt: Math.abs(i.transform[0]),
      }));
    pages.push({ widthIn: vp.width / IN, heightIn: vp.height / IN, items });
  }
  return pages;
}

const oneLine = (n: number, from = 1): LabelContent[] =>
  Array.from({ length: n }, (_, i) => ({ line1: `Slot ${String(from + i).padStart(2, "0")}`, line2: "" }));

const EPS = 0.005; // half a hundredth of an inch, about 0.13 mm

for (const id of ["avery8257", "avery5160"] as const) {
  const sheet = PUBLISHED[id];

  describe(`${sheet.name}, checked in inches against the published table`, () => {
    const template = TEMPLATES[id];

    it("keeps one page at exactly 8.5 by 11 inches", async () => {
      const out = await buildLabelPdf({ template, offsets: template.defaultOffsets, items: oneLine(1), startSlot: 1 });
      const [page] = await readInches(out.bytes);
      expect(page.widthIn).toBeCloseTo(8.5, 6);
      expect(page.heightIn).toBeCloseTo(11, 6);
      expect(page.widthIn * IN).toBeCloseTo(612, 6);
      expect(page.heightIn * IN).toBeCloseTo(792, 6);
    });

    it("holds 30 cells of the published size with the published pitch", async () => {
      expect(COLUMNS * ROWS).toBe(30);
      expect(template.labelsPerSheet).toBe(SLOTS);
      // The grid closes to the sheet both ways, worked out here by hand.
      const gutterX = sheet.pitchX - sheet.cellW;
      const gutterY = sheet.pitchY - sheet.cellH;
      expect(sheet.marginLeft * 2 + COLUMNS * sheet.cellW + (COLUMNS - 1) * gutterX).toBeCloseTo(8.5, 9);
      expect(sheet.marginTop * 2 + ROWS * sheet.cellH + (ROWS - 1) * gutterY).toBeCloseTo(11, 9);
    });

    it("puts all 30 labels inside their own published cell, with no ink across a die cut", async () => {
      const out = await buildLabelPdf({ template, offsets: template.defaultOffsets, items: oneLine(SLOTS), startSlot: 1 });
      const [page] = await readInches(out.bytes);
      expect(page.items).toHaveLength(SLOTS);
      for (let slot = 1; slot <= SLOTS; slot++) {
        const cell = publishedCell(sheet, slot);
        const item = page.items[slot - 1];
        expect(item.str).toBe(`Slot ${String(slot).padStart(2, "0")}`);
        expect(item.xIn).toBeGreaterThanOrEqual(cell.left - EPS);
        expect(item.rightIn).toBeLessThanOrEqual(cell.right + EPS);
        expect(item.baselineInFromTop).toBeGreaterThan(cell.top);
        expect(item.baselineInFromTop).toBeLessThan(cell.bottom);
        // The type must stay far below the die cut line, not merely reach it.
        expect(cell.bottom - item.baselineInFromTop).toBeGreaterThan(0.05);
      }
    });

    it("puts the four corner labels at the published corner positions", async () => {
      const out = await buildLabelPdf({ template, offsets: template.defaultOffsets, items: oneLine(SLOTS), startSlot: 1 });
      const [page] = await readInches(out.bytes);
      for (const slot of [1, 3, 28, 30]) {
        const cell = publishedCell(sheet, slot);
        const item = page.items[slot - 1];
        expect(item.baselineInFromTop).toBeGreaterThan(cell.top);
        expect(item.baselineInFromTop).toBeLessThan(cell.bottom);
        // Centered across the cell, so the text center sits close to the cell center.
        const center = (item.xIn + item.rightIn) / 2;
        expect(Math.abs(center - (cell.left + cell.right) / 2)).toBeLessThan(0.05);
      }
      expect(publishedCell(sheet, 1).left).toBeCloseTo(sheet.marginLeft, 9);
      expect(publishedCell(sheet, 30).right).toBeCloseTo(8.5 - sheet.marginLeft, 9);
      expect(publishedCell(sheet, 30).bottom).toBeCloseTo(11 - sheet.marginTop, 9);
    });

    it("keeps a full run of 30 on one page, and 31 labels on two", async () => {
      const one = await buildLabelPdf({ template, offsets: template.defaultOffsets, items: oneLine(30), startSlot: 1 });
      const two = await buildLabelPdf({ template, offsets: template.defaultOffsets, items: oneLine(31), startSlot: 1 });
      expect((await readInches(one.bytes)).length).toBe(1);
      const pages = await readInches(two.bytes);
      expect(pages.length).toBe(2);
      expect(pages[0].items).toHaveLength(30);
      expect(pages[1].items).toHaveLength(1);
      expect(pages[1].items[0].str).toBe("Slot 31");
    });
  });
}

describe("what the picker promises and what the PDF makes agree", () => {
  it("a run of 3 labels started in slot 30 makes page 1 hold one label and page 2 hold two", async () => {
    const template = TEMPLATES.avery8257;
    const plan = planRun(30, 3, template.labelsPerSheet);
    expect(plan.sheets.map((s) => s.filledSlots)).toEqual([[30], [1, 2]]);
    const out = await buildLabelPdf({ template, offsets: template.defaultOffsets, items: oneLine(3), startSlot: 30 });
    const pages = await readInches(out.bytes);
    expect(pages.length).toBe(plan.sheets.length);
    expect(pages[0].items).toHaveLength(1);
    expect(pages[1].items).toHaveLength(2);
    // The first label sits in the last cell of the first page, in inches.
    const last = publishedCell(PUBLISHED.avery8257, 30);
    expect(pages[0].items[0].baselineInFromTop).toBeGreaterThan(last.top);
    expect(pages[0].items[0].baselineInFromTop).toBeLessThan(last.bottom);
    // And the second page starts again at the first cell.
    const first = publishedCell(PUBLISHED.avery8257, 1);
    expect(pages[1].items[0].baselineInFromTop).toBeGreaterThan(first.top);
    expect(pages[1].items[0].baselineInFromTop).toBeLessThan(first.bottom);
  });
});
