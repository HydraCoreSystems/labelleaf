import { describe, expect, it } from "vitest";
import { addCuttingRun, queueToCsv, toLabelContent, updateEntry, removeEntry, entryFromTyped, type QueueEntry } from "./queue";
import { cuttingMarkText, nextMotherCode, recordRun, type MotherRecord } from "./mothers";
import { sanitizeStateReport, defaultState } from "../storage/storage";

const plant = (id: string, l1 = "Hoya carnosa", l2 = ""): QueueEntry => entryFromTyped(l1, { line1: l1, line2: l2 }, id);

describe("mother codes", () => {
  it("two mothers with the same name get different codes, so C01 is not ambiguous", () => {
    let mothers: MotherRecord[] = [];
    const a = recordRun(mothers, plant("a"), ["C01"], Date.UTC(2026, 11, 11));
    mothers = a.mothers;
    const b = recordRun(mothers, plant("b"), ["C01"], Date.UTC(2026, 11, 11));
    expect(a.code).toBe("M01");
    expect(b.code).toBe("M02");
    expect(nextMotherCode(b.mothers)).toBe("M03");
  });
  it("the code prints with the mark and goes in the CSV with the date", () => {
    const q = addCuttingRun([plant("a")], { parentId: "a", count: 2, motherCode: "M07", madeOn: "2026-12-11" });
    expect(q[0].motherCode).toBe("M07");
    expect(toLabelContent(q[1]).mark).toBe("M07 C01");
    expect(cuttingMarkText(q[2])).toBe("M07 C02");
    const rows = queueToCsv(q).split("\r\n");
    expect(rows[2]).toContain(",M07,C01,2026-12-11,");
  });
  it("a second run for the same mother keeps its code and adds to the same record", () => {
    const first = recordRun([], plant("a"), ["C01"], 0);
    const parent = { ...plant("a"), motherCode: first.code };
    const second = recordRun(first.mothers, parent, ["C02", "C03"], 86400000);
    expect(second.mothers).toHaveLength(1);
    expect(second.mothers[0].cuttings.map((c) => c.mark)).toEqual(["C01", "C02", "C03"]);
    expect(second.mothers[0].cuttings[2].madeOn).toBe("1970-01-02");
  });
  it("records survive the queue being cleared and removing the mother", () => {
    const r = recordRun([], plant("a"), ["C01"], 0);
    const s = { ...defaultState(), queue: [], mothers: r.mothers };
    expect(sanitizeStateReport(JSON.parse(JSON.stringify(s))).state.mothers).toEqual(r.mothers);
  });
});

describe("edit and remove rules", () => {
  const base = () => addCuttingRun([plant("a")], { parentId: "a", count: 2, motherCode: "M01", madeOn: "2026-12-11" });
  it("renaming a mother renames its queued cuttings", () => {
    const q = updateEntry(base(), "a", { line1: "Hoya pubicalyx" });
    expect(q.map((e) => e.line1)).toEqual(["Hoya pubicalyx", "Hoya pubicalyx", "Hoya pubicalyx"]);
    expect(q[1].mark).toBe("C01");
  });
  it("renaming a cutting makes it a plain plant label with no mother claim", () => {
    const q = updateEntry(base(), base()[1].id, { line1: "Hoya kerrii" });
    const e = q[1];
    expect(e.kind).toBe("plant");
    expect(e.mark).toBeUndefined();
    expect(e.motherCode).toBeUndefined();
    expect(e.parentId).toBeUndefined();
  });
  it("removing a mother leaves its cuttings with their code and mark", () => {
    const q = removeEntry(base(), "a");
    expect(q).toHaveLength(2);
    expect(q[0].motherCode).toBe("M01");
    expect(toLabelContent(q[0]).mark).toBe("M01 C01");
  });
  it("bad mother data in storage is dropped", () => {
    const raw = { version: 1, queue: [], mothers: [{ code: "bad", line1: "x", line2: "", createdOn: "2026-12-11", cuttings: [] }, { code: "M01", line1: "x", line2: "", createdOn: "nope", cuttings: [] }, 7] };
    expect(sanitizeStateReport(raw).state.mothers).toEqual([]);
  });
});
