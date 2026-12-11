import { describe, expect, it } from "vitest";
import { buildBackup, readBackup } from "./backup";
import { MemoryStore, defaultState, loadState, saveState, type PersistedState } from "./storage";

const sample = (): PersistedState => {
  const s = defaultState();
  s.settings.usualGenus = "Hoya";
  s.offsets = { avery5160: { xIn: 0.02, yIn: -0.04 } };
  s.queue = [
    { id: "m1", typed: "Hoya carnosa", line1: "Hoya carnosa", line2: "", name: null, source: "typed", kind: "plant" },
    { id: "c1", typed: "Hoya carnosa", line1: "Hoya carnosa", line2: "C07", name: null, source: "typed", kind: "cutting", mark: "C07", parentId: "m1", madeOn: "2026-12-01" },
  ] as unknown as PersistedState["queue"];
  return s;
};

describe("backup round trip", () => {
  it("export, wipe, import and read back keeps queue, mother links, settings and calibration", async () => {
    const original = sample();
    const text = buildBackup(original, Date.UTC(2026, 11, 11));
    const store = new MemoryStore(); // the wiped phone
    const read = readBackup(text);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    await saveState(store, read.state);
    const back = await loadState(store);
    expect(back.settings).toEqual(original.settings);
    expect(back.offsets).toEqual(original.offsets);
    expect(back.queue.map((e) => e.id)).toEqual(["m1", "c1"]);
    expect(back.queue[1].parentId).toBe("m1");
    expect(back.queue[1].mark).toBe("C07");
  });
  it("refuses text that is not a LabelLeaf backup", () => {
    for (const t of ["", "hello", "[]", "{}", JSON.stringify({ app: "Other", kind: "backup", version: 1 })]) {
      expect(readBackup(t).ok).toBe(false);
    }
  });
  it("refuses a newer backup instead of guessing", () => {
    expect(readBackup(JSON.stringify({ app: "LabelLeaf", kind: "backup", version: 2, state: {} }))).toEqual({ ok: false, reason: "newer" });
  });
  it("the backup carries no label counter", () => {
    expect(buildBackup(sample(), 0)).not.toMatch(/count|printed|entitle/i);
  });
  it("damaged entries inside a backup are dropped and counted, never trusted", () => {
    const s = sample();
    const text = buildBackup(s, 0).replace('"id":"c1"', '"id":"__proto__"');
    const r = readBackup(text);
    expect(r.ok && r.dropped).toBeGreaterThan(0);
  });
});
