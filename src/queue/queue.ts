import { generatePropagationRecords, sequenceMark } from "../core/propagation";
import type { PlantName } from "../core/types";
import type { Offer } from "../checker/types";

/**
 * One label in the queue. A plant entry is one label. A cutting entry is one
 * label for one cutting, with its own mark in the style of C08.
 */
export interface QueueEntry {
  id: string;
  typed: string; // exactly what the grower typed
  line1: string;
  line2: string;
  name: PlantName | null; // structured fields when the entry came from an offer
  source: "offer" | "typed";
  kind: "plant" | "cutting";
  mark?: string; // cutting entries only, for example "C08"
  parentId?: string; // cutting entries only
  motherCode?: string; // plant entries once they have cuttings, and their cutting entries: M07
  madeOn?: string; // cutting entries only, YYYY-MM-DD
}

export const MAX_RUN = 99; // the mark has two digits

let counter = 0;
export function newEntryId(): string {
  counter += 1;
  return `p${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function entryFromOffer(typed: string, offer: Offer, id: string = newEntryId()): QueueEntry {
  return { id, typed, line1: offer.line1, line2: offer.line2, name: offer.name, source: "offer", kind: "plant" };
}

/** The name goes in exactly as typed. No layer knew it, or the grower chose to keep it. */
export function entryFromTyped(
  typed: string,
  asTyped: { line1: string; line2: string },
  id: string = newEntryId()
): QueueEntry {
  return { id, typed, line1: asTyped.line1, line2: asTyped.line2, name: null, source: "typed", kind: "plant" };
}

export function addEntry(queue: QueueEntry[], entry: QueueEntry): QueueEntry[] {
  return [...queue, entry];
}

/**
 * Editing rules, so the mother link never lies:
 * 1. Editing a mother's name also updates its queued cuttings, which are the same plant.
 * 2. Editing a cutting to a different name makes it a plain plant label, with no mark and no mother code,
 *    because it no longer claims to be that mother's cutting. The mother's record keeps its history.
 * 3. Removing a mother leaves its queued cuttings in place, still carrying the mother code and mark.
 */
export function updateEntry(queue: QueueEntry[], id: string, patch: Partial<Omit<QueueEntry, "id">>): QueueEntry[] {
  const target = queue.find((e) => e.id === id);
  if (!target) return queue;
  const renamed = (patch.line1 !== undefined && patch.line1 !== target.line1) || (patch.line2 !== undefined && patch.line2 !== target.line2);
  if (target.kind === "cutting" && renamed) {
    return queue.map((e) => {
      if (e.id !== id) return e;
      const { mark: _m, parentId: _p, motherCode: _c, madeOn: _d, ...rest } = e;
      return { ...rest, ...patch, kind: "plant" as const };
    });
  }
  return queue.map((e) => {
    if (e.id === id) return { ...e, ...patch };
    if (renamed && target.kind === "plant" && e.parentId === id) {
      return { ...e, line1: patch.line1 ?? e.line1, line2: patch.line2 ?? e.line2, name: patch.name !== undefined ? patch.name : e.name, typed: patch.typed ?? e.typed, source: patch.source ?? e.source };
    }
    return e;
  });
}

/** A copy of one plant entry, placed straight after it. A cutting copy becomes a plain plant label, so no mark repeats. */
export function duplicateEntry(queue: QueueEntry[], id: string, newId: string = newEntryId()): QueueEntry[] {
  const at = queue.findIndex((e) => e.id === id);
  if (at < 0) return queue;
  const { mark: _m, parentId: _p, motherCode: _c, madeOn: _d, ...rest } = queue[at];
  const copy: QueueEntry = { ...rest, id: newId, kind: "plant" };
  return [...queue.slice(0, at + 1), copy, ...queue.slice(at + 1)];
}

export function removeEntry(queue: QueueEntry[], id: string): QueueEntry[] {
  return queue.filter((e) => e.id !== id);
}

/** Moves one entry to a new position. Positions are clamped to the list. */
export function moveEntry(queue: QueueEntry[], id: string, toIndex: number): QueueEntry[] {
  const from = queue.findIndex((e) => e.id === id);
  if (from < 0) return queue;
  const to = Math.max(0, Math.min(queue.length - 1, toIndex));
  if (to === from) return queue;
  const next = queue.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Where the cuttings screen starts. The start mark is held to C01 through C99 and the count to the room
 * left after it, so a run that cannot fit is never offered. At C96 it offers four. When the marks are all
 * used, full is true and nothing can be added.
 */
export function initialCuttingRun(next: number, wanted = 5): { start: number; count: number; full: boolean } {
  const full = next > MAX_RUN;
  const start = Math.min(Math.max(1, Math.floor(next) || 1), MAX_RUN);
  const room = MAX_RUN - start + 1;
  return { start, count: Math.max(1, Math.min(wanted, room)), full };
}

/** The next free sequence number for a plant's cuttings. */
export function nextCuttingSeq(queue: QueueEntry[], parentId: string): number {
  let highest = 0;
  for (const e of queue) {
    if (e.kind === "cutting" && e.parentId === parentId && e.mark) {
      const n = parseInt(e.mark.slice(1), 10);
      if (Number.isFinite(n)) highest = Math.max(highest, n);
    }
  }
  return highest + 1;
}

export interface CuttingRunInput {
  parentId: string;
  count: number;
  startSeq?: number; // defaults to the next free number for this plant
  dateTaken?: string;
  motherCode?: string; // the code kept for this mother, printed with each mark
  madeOn?: string;
}

/**
 * Adds one cutting label per cutting, straight after the plant and any
 * cuttings it already has. Goes through the lifted propagation logic, so the
 * quantity invariant holds: 10 cuttings make exactly 10 labels.
 */
export function addCuttingRun(queue: QueueEntry[], input: CuttingRunInput): QueueEntry[] {
  const parentIndex = queue.findIndex((e) => e.id === input.parentId);
  if (parentIndex < 0) throw new Error("Plant not found");
  const parent = queue[parentIndex];
  if (parent.kind !== "plant") throw new Error("A cutting run starts from a plant entry");
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > MAX_RUN) {
    throw new Error(`Enter a number from 1 to ${MAX_RUN}`);
  }
  const startSeq = input.startSeq ?? nextCuttingSeq(queue, parent.id);
  if (!Number.isInteger(startSeq) || startSeq < 1 || startSeq + input.count - 1 > MAX_RUN) {
    throw new Error(`Cutting marks run from C01 to C${MAX_RUN}`);
  }

  const taken = new Set(queue.filter((e) => e.parentId === parent.id && e.mark).map((e) => e.mark));
  const records = generatePropagationRecords({
    donor: {
      donor_id: parent.id,
      display_name: [parent.line1, parent.line2].filter(Boolean).join(" "),
      botanical_line1: parent.line1,
      botanical_line2: parent.line2,
    },
    startSeq,
    outputCount: input.count,
    dateTaken: input.dateTaken,
  });
  const created: QueueEntry[] = [];
  for (const r of records) {
    const mark = sequenceMark(r.propagation_id);
    if (taken.has(mark)) throw new Error(`${mark} is already in the queue for this plant`);
    created.push({
      id: r.propagation_id,
      typed: parent.typed,
      line1: r.label_line1 ?? "",
      line2: r.label_line2 ?? "",
      name: parent.name,
      source: parent.source,
      kind: "cutting",
      mark,
      parentId: parent.id,
      ...(input.motherCode ? { motherCode: input.motherCode } : {}),
      ...(input.madeOn ? { madeOn: input.madeOn } : {}),
    });
  }

  let insertAt = parentIndex + 1;
  while (insertAt < queue.length && queue[insertAt].parentId === parent.id) insertAt += 1;
  const withCode = input.motherCode ? queue.map((e, i) => (i === parentIndex ? { ...e, motherCode: input.motherCode } : e)) : queue;
  return [...withCode.slice(0, insertAt), ...created, ...withCode.slice(insertAt)];
}

/**
 * A spreadsheet runs a cell that starts with = + - @ or a tab or return as a formula. A typed name could
 * start that way, so such a cell gets a leading apostrophe, which spreadsheets show as plain text.
 */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvField(raw: string): string {
  const value = neutralizeFormula(raw);
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Excel opens a CSV without this mark as the phone's old text type, and accents turn to junk. */
export const CSV_BOM = "\uFEFF";

/** The queue as a spreadsheet file (CSV), in print order. */
export function queueToCsv(queue: QueueEntry[]): string {
  const rows = [["Position", "Line 1", "Line 2", "Mother code", "Mark", "Made on", "As typed"]];
  queue.forEach((e, i) =>
    rows.push([String(i + 1), e.line1, e.line2, e.motherCode ?? "", e.mark ?? "", e.madeOn ?? "", e.typed])
  );
  return rows.map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}

/** The part of an entry that gets printed on its label. */
export function toLabelContent(e: QueueEntry): { line1: string; line2: string; mark?: string } {
  return { line1: e.line1, line2: e.line2, mark: e.mark ? (e.motherCode ? `${e.motherCode} ${e.mark}` : e.mark) : undefined };
}
