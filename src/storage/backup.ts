import { sanitizeStateReport, type PersistedState } from "./storage";

/**
 * A backup is the queue (with each cutting's mother link and mark), settings and calibration, as plain text.
 * The free label count is left out on purpose, so a backup can never reset it.
 */
export const BACKUP_APP = "LabelLeaf";

export function buildBackup(state: PersistedState, now: number): string {
  return JSON.stringify({ app: BACKUP_APP, kind: "backup", version: 1, savedAt: new Date(now).toISOString(), state });
}

export type BackupRead = { ok: true; state: PersistedState; dropped: number } | { ok: false; reason: "empty" | "notBackup" | "newer" };

export function readBackup(text: string): BackupRead {
  const t = text.replace(/^﻿/, "").trim();
  if (!t) return { ok: false, reason: "empty" };
  let raw: unknown;
  try {
    raw = JSON.parse(t);
  } catch {
    return { ok: false, reason: "notBackup" };
  }
  if (!raw || typeof raw !== "object") return { ok: false, reason: "notBackup" };
  const r = raw as Record<string, unknown>;
  if (r.app !== BACKUP_APP || r.kind !== "backup") return { ok: false, reason: "notBackup" };
  if (r.version !== 1) return { ok: false, reason: "newer" };
  const rep = sanitizeStateReport(r.state);
  return { ok: true, state: rep.state, dropped: rep.dropped };
}
