import { LEGACY_5160_OFFSETS, TEMPLATES, clampOffset, firstPrintableTemplate, type Offsets, type TemplateId } from "../core/templates";
import { MAX_NAME_LENGTH, type NameType, type Qualifier } from "../core/types";
import type { QueueEntry } from "../queue/queue";
import { MAX_CUTTINGS_KEPT, MAX_MOTHERS, MOTHER_CODE, type MotherRecord } from "../queue/mothers";

/** The small slice of storage the app needs. AsyncStorage fits it as is. */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class MemoryStore implements KeyValueStore {
  private map = new Map<string, string>();
  async getItem(key: string) {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  async setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  async removeItem(key: string) {
    this.map.delete(key);
  }
}

export interface AppSettings {
  templateId: TemplateId;
  usualGenus: string;
}

/**
 * Everything LabelLeaf remembers. It lives on the phone only. There is no
 * account, so "per grower" means per install, and offsets are kept per template.
 */
export interface PersistedState {
  version: 1;
  queue: QueueEntry[];
  /** Mother plants and the dated cuttings made from them. Kept after the print queue is cleared. */
  mothers: MotherRecord[];
  settings: AppSettings;
  offsets: Partial<Record<TemplateId, Offsets>>;
  /** Named printers, each with its own calibration. The current numbers above belong to the active one. */
  profiles: PrinterProfile[];
  activeProfile: string | null;
  /**
   * True once this install starts Avery 5160 at zero. State saved by the first Android and iPhone releases
   * lacks it, and gets the old starting numbers written into it once, so nothing moves for existing growers.
   */
  zeroStart?: boolean;
}

export interface PrinterProfile {
  name: string;
  offsets: Partial<Record<TemplateId, Offsets>>;
}
export const MAX_PROFILES = 8;
export const MAX_PROFILE_NAME = 30;

export const STATE_KEY = "labelleaf.state.v1";

export function defaultState(): PersistedState {
  return { version: 1, queue: [], mothers: [], settings: { templateId: firstPrintableTemplate(), usualGenus: "" }, offsets: {}, profiles: [], activeProfile: null, zeroStart: true };
}

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export { MAX_NAME_LENGTH };
const MAX_FIELD = 200;
const MAX_QUEUE = 5000;
const UNSAFE_IDS = new Set(["__proto__", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty"]);
const MARK = /^C\d{2}$/;

const cap = (v: unknown, max = MAX_FIELD): string | null => (typeof v === "string" ? v.slice(0, max) : null);
const safeId = (v: unknown): string | null => {
  const id = cap(v, 80);
  return id && id.trim() !== "" && !UNSAFE_IDS.has(id) ? id : null;
};

function readOffsets(v: unknown): PersistedState["offsets"] {
  const out: PersistedState["offsets"] = {};
  const o = isRecord(v) ? v : {};
  for (const id of Object.keys(TEMPLATES) as TemplateId[]) {
    const x = has(o, id) ? o[id] : undefined;
    if (isRecord(x) && typeof x.xIn === "number" && typeof x.yIn === "number" && Number.isFinite(x.xIn) && Number.isFinite(x.yIn)) {
      out[id] = { xIn: clampOffset(x.xIn), yIn: clampOffset(x.yIn) };
    }
  }
  return out;
}

function readProfiles(v: unknown): PrinterProfile[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: PrinterProfile[] = [];
  for (const p of v.slice(0, MAX_PROFILES)) {
    if (!isRecord(p) || typeof p.name !== "string") continue;
    const name = p.name.trim().slice(0, MAX_PROFILE_NAME);
    if (!name || seen.has(name) || UNSAFE_IDS.has(name)) continue;
    seen.add(name);
    out.push({ name, offsets: readOffsets(p.offsets) });
  }
  return out;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Mother records, rebuilt field by field. Duplicate codes keep the first. */
function readMothers(v: unknown): MotherRecord[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: MotherRecord[] = [];
  for (const m of v.slice(0, MAX_MOTHERS)) {
    if (!isRecord(m) || typeof m.code !== "string" || !MOTHER_CODE.test(m.code) || seen.has(m.code)) continue;
    const line1 = cap(m.line1);
    const line2 = cap(m.line2);
    const createdOn = typeof m.createdOn === "string" && DAY.test(m.createdOn) ? m.createdOn : null;
    if (line1 === null || line2 === null || !createdOn) continue;
    const cuttings: MotherRecord["cuttings"] = [];
    if (Array.isArray(m.cuttings)) {
      for (const c of m.cuttings.slice(0, MAX_CUTTINGS_KEPT)) {
        if (isRecord(c) && typeof c.mark === "string" && MARK.test(c.mark) && typeof c.madeOn === "string" && DAY.test(c.madeOn)) {
          cuttings.push({ mark: c.mark, madeOn: c.madeOn });
        }
      }
    }
    seen.add(m.code);
    out.push({ code: m.code, line1, line2, createdOn, cuttings });
  }
  return out;
}

const QUALIFIERS = ["", "aff.", "cf.", "sp."];
const NAME_TYPES = ["Cultivar", "Form", "Descriptor"];

/** A structured name, rebuilt field by field. Anything off drops the whole name, never half of it. */
function readName(v: unknown): QueueEntry["name"] {
  if (!isRecord(v)) return null;
  const genus = cap(v.genus, 80);
  const species = cap(v.species, 80);
  const cultivar = cap(v.cultivar, 120);
  if (genus === null || species === null || cultivar === null) return null;
  if (typeof v.qualifier !== "string" || !QUALIFIERS.includes(v.qualifier)) return null;
  if (typeof v.name_type !== "string" || !NAME_TYPES.includes(v.name_type)) return null;
  if (typeof v.hybrid !== "boolean") return null;
  const infra = cap(v.infra, 80);
  return {
    genus,
    species,
    ...(infra ? { infra } : {}),
    qualifier: v.qualifier as Qualifier,
    cultivar,
    name_type: v.name_type as NameType,
    hybrid: v.hybrid,
  };
}

/**
 * One queue entry, rebuilt field by field from whatever was saved. Only known fields are copied, so
 * nothing else rides along. A bad required field drops the entry. A bad optional field is repaired.
 */
export function sanitizeEntry(raw: unknown): QueueEntry | null {
  if (!isRecord(raw)) return null;
  const id = safeId(raw.id);
  const typed = cap(raw.typed);
  const line1 = cap(raw.line1);
  const line2 = cap(raw.line2);
  if (!id || typed === null || line1 === null || line2 === null) return null;
  if (raw.kind !== "plant" && raw.kind !== "cutting") return null;
  if (raw.source !== "offer" && raw.source !== "typed") return null;
  const entry: QueueEntry = { id, typed, line1, line2, name: readName(raw.name), source: raw.source, kind: raw.kind };
  // The mark is text such as C08. A number or anything else is dropped, not trusted.
  if (typeof raw.mark === "string" && MARK.test(raw.mark)) entry.mark = raw.mark;
  const parent = safeId(raw.parentId);
  if (parent) entry.parentId = parent;
  if (typeof raw.motherCode === "string" && MOTHER_CODE.test(raw.motherCode)) entry.motherCode = raw.motherCode;
  if (typeof raw.madeOn === "string" && DAY.test(raw.madeOn)) entry.madeOn = raw.madeOn;
  return entry;
}

export interface Sanitized {
  state: PersistedState;
  /** Saved entries that could not be kept. */
  dropped: number;
}

/** Reads saved state. Anything damaged falls back to its default instead of crashing the app. */
export function sanitizeStateReport(raw: unknown): Sanitized {
  const base = defaultState();
  if (!isRecord(raw)) return { state: base, dropped: 0 };

  const list = Array.isArray(raw.queue) ? raw.queue.slice(0, MAX_QUEUE) : [];
  const seen = new Set<string>();
  const queue: QueueEntry[] = [];
  for (const item of list) {
    const e = sanitizeEntry(item);
    if (!e || seen.has(e.id)) continue; // bad entries and repeated identifiers are dropped
    seen.add(e.id);
    queue.push(e);
  }
  const dropped = (Array.isArray(raw.queue) ? raw.queue.length : 0) - queue.length;

  const s = isRecord(raw.settings) ? raw.settings : {};
  const templateId =
    typeof s.templateId === "string" && has(TEMPLATES, s.templateId) ? (s.templateId as TemplateId) : base.settings.templateId;
  const usualGenus = typeof s.usualGenus === "string" ? s.usualGenus.slice(0, 60) : "";

  const offsets: PersistedState["offsets"] = {};
  const o = isRecord(raw.offsets) ? raw.offsets : {};
  for (const id of Object.keys(TEMPLATES) as TemplateId[]) {
    const v = has(o, id) ? o[id] : undefined;
    if (isRecord(v) && typeof v.xIn === "number" && typeof v.yIn === "number" && Number.isFinite(v.xIn) && Number.isFinite(v.yIn)) {
      offsets[id] = { xIn: clampOffset(v.xIn), yIn: clampOffset(v.yIn) };
    }
  }

  const profiles = readProfiles(raw.profiles);
  const active = typeof raw.activeProfile === "string" && profiles.some((p) => p.name === raw.activeProfile) ? raw.activeProfile : null;

  // Saved by an earlier release: keep the old Avery 5160 starting numbers for this install, once.
  const zeroStart = raw.zeroStart === true;
  if (!zeroStart && !offsets.avery5160) offsets.avery5160 = { ...LEGACY_5160_OFFSETS };
  return { state: { version: 1, queue, mothers: readMothers(raw.mothers), settings: { templateId, usualGenus }, offsets, profiles, activeProfile: active, zeroStart: true }, dropped };
}

export const sanitizeState = (raw: unknown): PersistedState => sanitizeStateReport(raw).state;

/**
 * How the saved state read.
 * missing: nothing was ever saved, so a fresh start is right and saving may begin.
 * ok: read cleanly.
 * repaired: read, but some entries could not be kept. The raw text is set aside first.
 * damaged: not readable as LabelLeaf state. The raw text is set aside and the app starts empty.
 * unreadable: the phone's storage failed. Nothing was read and nothing may be saved over it.
 */
export type LoadStatus = "missing" | "ok" | "repaired" | "damaged" | "unreadable";

export interface Loaded {
  state: PersistedState;
  status: LoadStatus;
  dropped: number;
  /** False when saving now could destroy something that may still be recovered. */
  canSave: boolean;
}

export const RECOVERY_PREFIX = "labelleaf.state.recovery.";

export async function loadStateChecked(store: KeyValueStore, now: () => number = Date.now): Promise<Loaded> {
  let text: string | null;
  try {
    text = await store.getItem(STATE_KEY);
  } catch {
    return { state: defaultState(), status: "unreadable", dropped: 0, canSave: false };
  }
  if (text === null || text === undefined) return { state: defaultState(), status: "missing", dropped: 0, canSave: true };

  // Set the raw text aside before anything can replace it. If that fails, saving stays off.
  const keepRaw = async (): Promise<boolean> => {
    try {
      await store.setItem(`${RECOVERY_PREFIX}${now()}`, text as string);
      return true;
    } catch {
      return false;
    }
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { state: defaultState(), status: "damaged", dropped: 0, canSave: await keepRaw() };
  }
  if (!isRecord(parsed) || parsed.version !== 1) {
    return { state: defaultState(), status: "damaged", dropped: 0, canSave: await keepRaw() };
  }
  const { state, dropped } = sanitizeStateReport(parsed);
  if (dropped > 0) return { state, status: "repaired", dropped, canSave: await keepRaw() };
  return { state, status: "ok", dropped: 0, canSave: true };
}

export async function loadState(store: KeyValueStore): Promise<PersistedState> {
  return (await loadStateChecked(store)).state;
}

export async function saveState(store: KeyValueStore, state: PersistedState): Promise<void> {
  await store.setItem(STATE_KEY, JSON.stringify(state));
}

/**
 * Saves state after each change. Does nothing while saving is off, so a list that could not be read is
 * never replaced by an empty one. The first failure is reported, later ones are not repeated.
 */
export function createSaver(store: KeyValueStore, opts: { canSave: () => boolean; onFail: () => void }) {
  let reported = false;
  return async (state: PersistedState): Promise<void> => {
    if (!opts.canSave()) return;
    try {
      await saveState(store, state);
    } catch {
      if (!reported) {
        reported = true;
        opts.onFail();
      }
    }
  };
}
