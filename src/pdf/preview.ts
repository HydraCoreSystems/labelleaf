// The on screen preview uses the same layout code as the PDF, so what the grower sees is where the
// ink goes: the same centering, the same relative type size, the same shrink to fit and the same warnings.
// Only the typeface differs, because the phone draws with its own sans serif and the PDF with Helvetica.

import { PDFDocument, StandardFonts } from "pdf-lib";
import { TEMPLATES, inToPt, isPrintable, slotRect, type TemplateId } from "../core/templates";
import { layoutLabel, type DrawOp, type LabelContent, type LabelWarning } from "./sheet";

type Fonts = Parameters<typeof layoutLabel>[0];
let fontsPromise: Promise<Fonts> | null = null;

function fonts(): Promise<Fonts> {
  fontsPromise ??= PDFDocument.create().then(async (doc) => ({
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
    mono: await doc.embedFont(StandardFonts.CourierBold),
  }));
  return fontsPromise;
}

export interface Face {
  widthPt: number; // one label cell
  heightPt: number;
  ops: DrawOp[]; // x and baseline measured from the cell's top left corner
  warnings: Omit<LabelWarning, "sheet" | "slot">[];
}

/** One label as it will print, in points from the top left of its cell, with no calibration offset. */
export async function previewFace(templateId: TemplateId, label: LabelContent): Promise<Face | null> {
  const template = TEMPLATES[templateId];
  if (!isPrintable(template) || !template.layout || !template.content) return null;
  const cell = slotRect(template.layout, 1);
  const out = layoutLabel(await fonts(), template.layout, template.content, { xIn: 0, yIn: 0 }, 1, label);
  const left = inToPt(cell.xIn);
  const top = inToPt(cell.yIn);
  return {
    widthPt: inToPt(cell.widthIn),
    heightPt: inToPt(cell.heightIn),
    ops: out.ops.map((o) => ({ ...o, x: o.x - left, baseline: o.baseline - top })),
    warnings: out.warnings,
  };
}
