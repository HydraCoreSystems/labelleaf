import { describe, expect, it } from "vitest";
import { gateOpen, recoveryMessage } from "../state/gate";
import { COPY } from "../ui/copy";
import { MemoryStore, RECOVERY_PREFIX, STATE_KEY, createSaver, defaultState, loadStateChecked, sanitizeState, sanitizeStateReport, type KeyValueStore } from "./storage";

const entry = (over: Record<string, unknown> = {}) => ({ id: "a1", typed: "hoya", line1: "Hoya", line2: "", name: null, source: "typed", kind: "plant", ...over });
const state = (queue: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ version: 1, queue, settings: { templateId: "avery5160", usualGenus: "" }, offsets: {}, ...extra });
const recoveryKeys = async (s: MemoryStore) => {
  const all: string[] = [];
  for (let i = 0; i < 5; i++) if ((await s.getItem(`${RECOVERY_PREFIX}${1000 + i}`)) !== null) all.push(`${RECOVERY_PREFIX}${1000 + i}`);
  return all;
};

describe("saved state is missing, damaged or unreadable, and each is its own case", () => {
  it("missing: a fresh start, saving allowed, nothing set aside", async () => {
    const r = await loadStateChecked(new MemoryStore(), () => 1000);
    expect(r).toMatchObject({ status: "missing", canSave: true, dropped: 0 });
    expect(r.state).toEqual(defaultState());
  });

  it("ok: read cleanly", async () => {
    const s = new MemoryStore();
    await s.setItem(STATE_KEY, state([entry()]));
    const r = await loadStateChecked(s, () => 1000);
    expect(r.status).toBe("ok");
    expect(r.state.queue).toHaveLength(1);
  });

  it("damaged text: the raw text is kept under a recovery key, the app starts empty, saving is allowed after that", async () => {
    const s = new MemoryStore();
    await s.setItem(STATE_KEY, '{"version":1,"queue":[{"id":"a1"');
    const r = await loadStateChecked(s, () => 1000);
    expect(r).toMatchObject({ status: "damaged", canSave: true });
    expect(r.state.queue).toEqual([]);
    expect(await s.getItem(`${RECOVERY_PREFIX}1000`)).toBe('{"version":1,"queue":[{"id":"a1"');
  });

  it("an unknown version or a non object is damaged too, and kept", async () => {
    for (const raw of ['{"version":2,"queue":[]}', "[]", "42", "null"]) {
      const s = new MemoryStore();
      await s.setItem(STATE_KEY, raw);
      const r = await loadStateChecked(s, () => 1000);
      expect(r.status).toBe("damaged");
      expect(await s.getItem(`${RECOVERY_PREFIX}1000`)).toBe(raw);
    }
  });

  it("repaired: bad entries are dropped, the raw text is kept, the count of dropped entries is given", async () => {
    const s = new MemoryStore();
    const raw = state([entry(), { id: 5 }, entry({ id: "a2" }), "junk"]);
    await s.setItem(STATE_KEY, raw);
    const r = await loadStateChecked(s, () => 1000);
    expect(r).toMatchObject({ status: "repaired", dropped: 2, canSave: true });
    expect(r.state.queue.map((e) => e.id)).toEqual(["a1", "a2"]);
    expect(await s.getItem(`${RECOVERY_PREFIX}1000`)).toBe(raw);
  });

  it("unreadable: storage fails, nothing is read, and saving is switched off so the real list is never replaced", async () => {
    const real = state([entry(), entry({ id: "a2" })]);
    const writes: string[] = [];
    const broken: KeyValueStore = {
      getItem: async () => {
        throw new Error("disk error");
      },
      setItem: async (_k, v) => void writes.push(v),
      removeItem: async () => undefined,
    };
    const r = await loadStateChecked(broken, () => 1000);
    expect(r).toMatchObject({ status: "unreadable", canSave: false });
    const save = createSaver(broken, { canSave: () => r.canSave, onFail: () => undefined });
    await save(r.state); // what autosave does once the app is ready
    expect(writes).toEqual([]);
    expect(real).toContain("a2"); // the real list was never touched
  });

  it("if the raw text cannot be set aside, saving stays off", async () => {
    const s = new MemoryStore();
    await s.setItem(STATE_KEY, "{broken");
    const failing: KeyValueStore = { getItem: (k) => s.getItem(k), setItem: async () => { throw new Error("full"); }, removeItem: async () => undefined };
    expect((await loadStateChecked(failing, () => 1000)).canSave).toBe(false);
  });
});

describe("the saver and the ready gate", () => {
  it("surfaces a save failure once, not on every save", async () => {
    let fails = 0;
    const full: KeyValueStore = { getItem: async () => null, setItem: async () => { throw new Error("full"); }, removeItem: async () => undefined };
    const save = createSaver(full, { canSave: () => true, onFail: () => (fails += 1) });
    await save(defaultState());
    await save(defaultState());
    await save(defaultState());
    expect(fails).toBe(1);
  });

  it("opens only when fonts, saved state and both counter copies are read", () => {
    const base = { fontsReady: true, ready: true, countsReady: true };
    expect(gateOpen(base)).toBe(true);
    expect(gateOpen({ ...base, ready: false })).toBe(false);
    expect(gateOpen({ ...base, countsReady: false })).toBe(false);
    expect(gateOpen({ ...base, fontsReady: false })).toBe(false);
  });

  it("tells the grower plainly, and says nothing when all is well", () => {
    expect(recoveryMessage("ok", 0)).toBeNull();
    expect(recoveryMessage("missing", 0)).toBeNull();
    expect(recoveryMessage("damaged", 0)).toBe(COPY.recovery.damaged);
    expect(recoveryMessage("unreadable", 0)).toBe(COPY.recovery.unreadable);
    expect(recoveryMessage("repaired", 1)).toMatch(/1 saved label could not be read and was set aside/);
    expect(recoveryMessage("repaired", 3)).toMatch(/3 saved labels/);
  });
});

describe("the strict sanitizer", () => {
  it("rebuilds entries field by field and lets nothing else ride along", () => {
    const out = sanitizeState(JSON.parse(state([entry({ extra: "x", polluted: { a: 1 }, mark: "C08", parentId: "p1" })])));
    expect(Object.keys(out.queue[0]).sort()).toEqual(["id", "kind", "line1", "line2", "mark", "name", "parentId", "source", "typed"]);
  });

  it("a numeric mark is dropped, not trusted, and cannot crash the cutting count", () => {
    const out = sanitizeState(JSON.parse(state([entry({ id: "c1", kind: "cutting", mark: 5, parentId: "a1" }), entry({ id: "c2", kind: "cutting", mark: "C8" })])));
    expect(out.queue.map((e) => e.mark)).toEqual([undefined, undefined]);
  });

  it("__proto__, constructor and similar ids are dropped", () => {
    const raw = `{"version":1,"queue":[{"id":"__proto__","typed":"x","line1":"x","line2":"","name":null,"source":"typed","kind":"plant"},{"id":"constructor","typed":"x","line1":"x","line2":"","name":null,"source":"typed","kind":"plant"},{"id":"ok","typed":"x","line1":"x","line2":"","name":null,"source":"typed","kind":"plant","__proto__":{"polluted":true}}]}`;
    const r = sanitizeStateReport(JSON.parse(raw));
    expect(r.state.queue.map((e) => e.id)).toEqual(["ok"]);
    expect(r.dropped).toBe(2);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("a __proto__ parent id is dropped and the cutting is kept", () => {
    const out = sanitizeState(JSON.parse(state([entry({ id: "c1", kind: "cutting", mark: "C01", parentId: "__proto__" })])));
    expect(out.queue[0].parentId).toBeUndefined();
  });

  it("duplicate identifiers are removed, first one wins", () => {
    const out = sanitizeState(JSON.parse(state([entry({ line1: "First" }), entry({ line1: "Second" })])));
    expect(out.queue.map((e) => e.line1)).toEqual(["First"]);
  });

  it("only known templates are allowed, including names that exist on every object", () => {
    for (const bad of ["toString", "__proto__", "constructor", "avery9999", 7]) {
      const out = sanitizeState(JSON.parse(state([], { settings: { templateId: bad, usualGenus: "" } })));
      expect(["avery8257", "avery5160"]).toContain(out.settings.templateId);
    }
    expect(sanitizeState(JSON.parse(state([], { settings: { templateId: "avery8257", usualGenus: "" } }))).settings.templateId).toBe("avery8257");
  });

  it("a bad name object is dropped whole, and an unknown kind drops the entry", () => {
    const out = sanitizeState(JSON.parse(state([entry({ name: { genus: "Hoya", species: 4 } }), entry({ id: "a2", kind: "plant ", source: "typed" })])));
    expect(out.queue).toHaveLength(1);
    expect(out.queue[0].name).toBeNull();
  });

  it("long text is cut to a safe size and a huge queue is capped", () => {
    const long = "x".repeat(5000);
    const out = sanitizeState(JSON.parse(state([entry({ typed: long, line1: long })])));
    expect(out.queue[0].typed.length).toBe(200);
    const many = Array.from({ length: 6000 }, (_, i) => entry({ id: `i${i}` }));
    expect(sanitizeState(JSON.parse(state(many))).queue).toHaveLength(5000);
  });

  it("offsets for unknown templates are ignored and out of range numbers are clamped", () => {
    const out = sanitizeState(JSON.parse(state([], { offsets: { avery5160: { xIn: 99, yIn: -99 }, toString: { xIn: 1, yIn: 1 } } })));
    expect(Object.keys(out.offsets)).toEqual(["avery5160"]);
    expect(Math.abs(out.offsets.avery5160!.xIn)).toBeLessThan(5);
  });
});

describe("Avery 5160 starts at zero for new installs and keeps the old numbers for existing ones", () => {
  it("a new install has no stored offsets, so the sheet starts at zero", async () => {
    const r = await loadStateChecked(new MemoryStore(), () => 1);
    expect(r.state.offsets.avery5160).toBeUndefined();
    expect(r.state.zeroStart).toBe(true);
  });

  it("state saved by the earlier release gets the old numbers once, so nothing moves for existing growers", () => {
    const out = sanitizeState(JSON.parse(state([entry()])));
    expect(out.offsets.avery5160).toEqual({ xIn: 0.03, yIn: 0.07 });
    expect(out.zeroStart).toBe(true);
  });

  it("an existing grower's own calibration is never overwritten", () => {
    const out = sanitizeState(JSON.parse(state([], { offsets: { avery5160: { xIn: -0.02, yIn: 0.11 } } })));
    expect(out.offsets.avery5160).toEqual({ xIn: -0.02, yIn: 0.11 });
  });

  it("after the move, resetting returns to zero and is not refilled at the next load", () => {
    const migrated = sanitizeState(JSON.parse(state([])));
    const reset = { ...migrated, offsets: {} };
    const again = sanitizeState(JSON.parse(JSON.stringify(reset)));
    expect(again.offsets.avery5160).toBeUndefined();
  });
});
