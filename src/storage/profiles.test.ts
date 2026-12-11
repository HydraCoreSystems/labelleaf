import { describe, expect, it } from "vitest";
import { removeProfile, saveProfile, useProfile, withActiveProfile } from "./profiles";
import { MAX_PROFILES, defaultState, sanitizeStateReport } from "./storage";
import { MAX_OFFSET_IN, clampOffset } from "../core/templates";

const withOffsets = (x: number, y: number) => ({ ...defaultState(), offsets: { avery8257: { xIn: x, yIn: y } } });

describe("printer profiles", () => {
  it("two printers keep two answers and switch between them", () => {
    let s = saveProfile(withOffsets(0.1, 0.2), "Office laser");
    s = { ...s, offsets: { avery8257: { xIn: -0.3, yIn: 0 } } };
    s = saveProfile(s, "Home inkjet");
    expect(s.activeProfile).toBe("Home inkjet");
    s = useProfile(s, "Office laser");
    expect(s.offsets.avery8257).toEqual({ xIn: 0.1, yIn: 0.2 });
    s = useProfile(s, "Home inkjet");
    expect(s.offsets.avery8257).toEqual({ xIn: -0.3, yIn: 0 });
  });
  it("nudging while a printer is active updates that printer only", () => {
    let s = saveProfile(withOffsets(0, 0), "A");
    s = saveProfile({ ...s, offsets: { avery8257: { xIn: 0.2, yIn: 0 } } }, "B");
    s = withActiveProfile({ ...s, offsets: { avery8257: { xIn: 0.25, yIn: 0 } } });
    expect(s.profiles.find((p) => p.name === "B")!.offsets.avery8257!.xIn).toBe(0.25);
    expect(s.profiles.find((p) => p.name === "A")!.offsets.avery8257!.xIn).toBe(0);
  });
  it("removing a printer keeps the current numbers", () => {
    let s = saveProfile(withOffsets(0.1, 0.1), "A");
    s = removeProfile(s, "A");
    expect(s.profiles).toEqual([]);
    expect(s.activeProfile).toBeNull();
    expect(s.offsets.avery8257).toEqual({ xIn: 0.1, yIn: 0.1 });
  });
  it("holds at 8 and ignores a blank name", () => {
    let s = defaultState();
    for (let i = 0; i < 12; i++) s = saveProfile(s, `P${i}`);
    expect(s.profiles).toHaveLength(MAX_PROFILES);
    expect(saveProfile(defaultState(), "   ").profiles).toEqual([]);
  });
  it("bad saved profiles are rebuilt or dropped", () => {
    const raw = { version: 1, queue: [], profiles: [{ name: "__proto__", offsets: {} }, { name: "Ok", offsets: { avery8257: { xIn: 9, yIn: "x" }, avery5160: { xIn: 0.1, yIn: 0.1 } } }, 4], activeProfile: "Gone" };
    const { state } = sanitizeStateReport(raw);
    expect(state.profiles).toEqual([{ name: "Ok", offsets: { avery5160: { xIn: 0.1, yIn: 0.1 } } }]);
    expect(state.activeProfile).toBeNull();
  });
});

describe("calibration range", () => {
  it("reaches a half inch, so a printer with a large feed error can be corrected", () => {
    expect(MAX_OFFSET_IN).toBe(0.5);
    expect(clampOffset(0.45)).toBe(0.45);
    expect(clampOffset(2)).toBe(0.5);
  });
});
