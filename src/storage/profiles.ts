import { MAX_PROFILES, MAX_PROFILE_NAME, type PersistedState } from "./storage";

/**
 * Printer profiles. The state's current offsets always belong to the active profile, so everything that
 * prints reads one place. Saving a name copies the current numbers under it. Using a name loads its numbers.
 * Removing a profile deletes only the saved copy, never the current numbers.
 */

const clean = (name: string): string => name.trim().replace(/\s+/g, " ").slice(0, MAX_PROFILE_NAME);

/** Keeps the active profile's saved copy in step with the current numbers. */
export function withActiveProfile(s: PersistedState): PersistedState {
  if (!s.activeProfile) return s;
  return { ...s, profiles: s.profiles.map((p) => (p.name === s.activeProfile ? { ...p, offsets: { ...s.offsets } } : p)) };
}

export function saveProfile(s: PersistedState, rawName: string): PersistedState {
  const name = clean(rawName);
  if (!name) return s;
  const others = s.profiles.filter((p) => p.name !== name);
  if (others.length >= MAX_PROFILES) return s;
  return { ...s, profiles: [...others, { name, offsets: { ...s.offsets } }], activeProfile: name };
}

export function useProfile(s: PersistedState, name: string): PersistedState {
  const p = s.profiles.find((x) => x.name === name);
  return p ? { ...s, offsets: { ...p.offsets }, activeProfile: name } : s;
}

export function removeProfile(s: PersistedState, name: string): PersistedState {
  return { ...s, profiles: s.profiles.filter((p) => p.name !== name), activeProfile: s.activeProfile === name ? null : s.activeProfile };
}
