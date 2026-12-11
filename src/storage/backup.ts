import { sanitizeStateReport, type PersistedState } from "./storage";

/**
 * A backup is the queue (with each cutting's mother link and mark), settings and calibration, as plain text.
 * The free label count is left out on purpose, so a backup can never reset it.
 */
export const BACKUP_APP = "LabelLeaf";
export const MAX_BACKUP_CHARS = 2_000_000;

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function buildBackup(state: PersistedState, now: number): string {
  return JSON.stringify({ app: BACKUP_APP, kind: "backup", version: 1, savedAt: new Date(now).toISOString(), state });
}

export type BackupRead = { ok: true; state: PersistedState; dropped: number } | { ok: false; reason: "empty" | "notBackup" | "newer" };

export function readBackup(text: string): BackupRead {
  if (text.length > MAX_BACKUP_CHARS) return { ok: false, reason: "notBackup" };
  const t = text.replace(/^\uFEFF/, "").trim();
  if (!t) return { ok: false, reason: "empty" };
  let raw: unknown;
  try {
    raw = JSON.parse(t);
  } catch {
    return { ok: false, reason: "notBackup" };
  }
  if (!isRecord(raw)) return { ok: false, reason: "notBackup" };
  if (raw.app !== BACKUP_APP || raw.kind !== "backup") return { ok: false, reason: "notBackup" };
  if (typeof raw.version !== "number" || !Number.isFinite(raw.version)) return { ok: false, reason: "notBackup" };
  if (raw.version > 1) return { ok: false, reason: "newer" };
  if (raw.version !== 1) return { ok: false, reason: "notBackup" };

  const st = raw.state;
  if (!isRecord(st)) return { ok: false, reason: "notBackup" };
  if (st.version !== 1) return { ok: false, reason: "notBackup" };
  if (!Array.isArray(st.queue)) return { ok: false, reason: "notBackup" };
  if (!isRecord(st.settings)) return { ok: false, reason: "notBackup" };
  if (st.mothers !== undefined && !Array.isArray(st.mothers)) return { ok: false, reason: "notBackup" };
  if (st.profiles !== undefined && !Array.isArray(st.profiles)) return { ok: false, reason: "notBackup" };
  if (st.offsets !== undefined && !isRecord(st.offsets)) return { ok: false, reason: "notBackup" };

  const rep = sanitizeStateReport(st);
  return { ok: true, state: rep.state, dropped: rep.dropped };
}
