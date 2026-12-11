import type { QueueEntry } from "./queue";

/**
 * A short, stable code for each mother plant, printed with the cutting mark (M07 C08), so a cutting traces
 * to one mother even when two mothers share a name or the print queue has been cleared.
 * Records are kept after the queue clears. They are plain text on this phone and nothing else.
 */
export interface MotherRecord {
  code: string; // M01, M02 ...
  line1: string;
  line2: string;
  createdOn: string; // YYYY-MM-DD
  cuttings: { mark: string; madeOn: string }[];
}

export const MOTHER_CODE = /^M\d{2,4}$/;
export const MAX_MOTHERS = 9999;
export const MAX_CUTTINGS_KEPT = 5000;

export const isoDay = (now: number): string => new Date(now).toISOString().slice(0, 10);

export function nextMotherCode(mothers: MotherRecord[]): string {
  let n = 0;
  for (const m of mothers) n = Math.max(n, parseInt(m.code.slice(1), 10) || 0);
  return `M${String(n + 1).padStart(2, "0")}`;
}

/**
 * Gives a plant entry its mother code the first time it gets a cutting, and returns the records with the
 * new cuttings added. The caller stores the code on the entry.
 */
export function recordRun(
  mothers: MotherRecord[],
  parent: QueueEntry,
  marks: string[],
  now: number
): { mothers: MotherRecord[]; code: string } {
  const day = isoDay(now);
  const existing = parent.motherCode ? mothers.find((m) => m.code === parent.motherCode) : undefined;
  const code = existing?.code ?? parent.motherCode ?? nextMotherCode(mothers);
  const base = existing ?? { code, line1: parent.line1, line2: parent.line2, createdOn: day, cuttings: [] };
  const merged: MotherRecord = {
    ...base,
    line1: parent.line1,
    line2: parent.line2,
    cuttings: [...base.cuttings, ...marks.map((mark) => ({ mark, madeOn: day }))].slice(-MAX_CUTTINGS_KEPT),
  };
  const rest = mothers.filter((m) => m.code !== code);
  return { mothers: [...rest, merged].slice(-MAX_MOTHERS).sort((a, b) => a.code.localeCompare(b.code)), code };
}

/** The label words for a cutting: the mother code and the mark. */
export function cuttingMarkText(e: Pick<QueueEntry, "mark" | "motherCode">): string | undefined {
  if (!e.mark) return undefined;
  return e.motherCode ? `${e.motherCode} ${e.mark}` : e.mark;
}
