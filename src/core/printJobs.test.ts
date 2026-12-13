import { describe, expect, it } from "vitest";
import { MemoryStore } from "../storage/storage";
import { addLabels, printGate, type Counter } from "./counter";
import { FAILED_HOLD_MS, FOLLOW_MS, createPrintTracker, labelsPrinted, recordPrint, type PrintJobReport, type PrintJobState } from "./printJobs";

type Says = PrintJobState | PrintJobReport | "error";

/** A print system whose job reports the test sets, wired to a real counter the way the app wires it. */
function rig(store = new MemoryStore(), says: Record<string, Says> = {}) {
  let counter: Counter = { used: 0 };
  let held = 0;
  let clock = 1_000_000;
  const tracker = createPrintTracker({
    store,
    now: () => clock,
    stateOf: async (id) => {
      const s = says[id] ?? "unknown";
      if (s === "error") throw new Error("no answer");
      return typeof s === "string" ? { state: s } : s;
    },
    onCompleted: (n) => (counter = addLabels(counter, n)),
    onHeld: (n) => (held = n),
  });
  const print = async (jobId: string, labels: number, perPage: number[] = []) => {
    says[jobId] ??= "created";
    recordPrint({ kind: "job", jobId, perPage }, labels, {
      count: () => expect.fail("an Android job was counted at once"),
      follow: (id, n, pp) => void tracker.follow(id, n, pp),
    });
    await tracker.check();
  };
  return { store, says, tracker, print, used: () => counter.used, held: () => held, wait: (ms: number) => (clock += ms) };
}

describe("an Android print job", () => {
  it("deducts when it completes, once", async () => {
    const r = rig();
    await r.print("a", 12);
    for (const s of ["queued", "started", "blocked"] as const) {
      r.says.a = s;
      await r.tracker.check();
      expect(r.used()).toBe(0);
    }
    r.says.a = "completed";
    await Promise.all([r.tracker.check(), r.tracker.check()]);
    await r.tracker.check();
    expect(r.used()).toBe(12);
    expect(r.held()).toBe(0);
  });

  it("does not deduct when cancelled in the dialog", async () => {
    const r = rig();
    await r.print("a", 12);
    r.says.a = "cancelled";
    await r.tracker.check();
    expect(r.used()).toBe(0);
    expect(r.held()).toBe(0);
  });

  it("does not deduct when cancelled after Print was pressed", async () => {
    const r = rig();
    await r.print("a", 12);
    r.says.a = "queued";
    await r.tracker.check();
    r.says.a = "cancelled";
    await r.tracker.check();
    r.says.a = "completed"; // a job once cancelled is no longer followed
    await r.tracker.check();
    expect(r.used()).toBe(0);
  });

  it("does not deduct a job the phone can no longer find", async () => {
    const r = rig();
    await r.print("a", 5);
    delete r.says.a;
    await r.tracker.check();
    expect(r.used()).toBe(0);
    expect(r.held()).toBe(0);
  });

  it("keeps asking when there is no answer", async () => {
    const r = rig();
    await r.print("a", 5);
    r.says.a = "error";
    await r.tracker.check();
    r.says.a = "completed";
    await r.tracker.check();
    expect(r.used()).toBe(5);
  });

  it("is still followed after the app's screens are rebuilt", async () => {
    const first = rig();
    await first.print("a", 7);
    const second = rig(first.store, { a: "completed" });
    await second.tracker.check();
    expect(second.used()).toBe(7);
  });

  it("holds its labels against the free count while waiting, and gives them back on cancel", async () => {
    const r = rig();
    await r.print("a", 30);
    expect(r.used()).toBe(0);
    expect(printGate({ used: r.used() + r.held() }, false, 1).allowed).toBe(false);
    expect(printGate({ used: r.used() + r.held() }, true, 500).allowed).toBe(true);
    r.says.a = "cancelled";
    await r.tracker.check();
    expect(printGate({ used: r.used() + r.held() }, false, 30).allowed).toBe(true);
  });

  it("deducts only the completed one of two jobs", async () => {
    const r = rig();
    await r.print("a", 3);
    await r.print("b", 4);
    r.says.a = "cancelled";
    r.says.b = "completed";
    await r.tracker.check();
    expect(r.used()).toBe(4);
  });
});

describe("what a completed job counts", () => {
  it("counts copies: 30 labels printed twice is 60", async () => {
    const r = rig();
    await r.print("a", 30, [30]);
    r.says.a = { state: "completed", copies: 2, pages: [0, 2147483647] };
    await r.tracker.check();
    expect(r.used()).toBe(60);
  });

  it("counts only the pages chosen: 70 labels over three pages, page 2 only", () => {
    const job = { id: "a", labels: 70, perPage: [30, 30, 10] };
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [1, 1] })).toBe(30);
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [0, 0, 2, 2] })).toBe(40);
    expect(labelsPrinted(job, { state: "completed", copies: 3, pages: [1, 99] })).toBe(120);
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [0, 2147483647] })).toBe(70);
  });

  it("counts the whole run once when the report has no copies or pages", () => {
    const job = { id: "a", labels: 9, perPage: [9] };
    expect(labelsPrinted(job, { state: "completed" })).toBe(9);
    expect(labelsPrinted(job, { state: "completed", copies: 0, pages: [] })).toBe(9);
    expect(labelsPrinted({ id: "b", labels: 9 }, { state: "completed", copies: 2, pages: [0, 0] })).toBe(18);
  });

  it("a page range that matches no page counts nothing", () => {
    expect(labelsPrinted({ id: "a", labels: 9, perPage: [9] }, { state: "completed", copies: 1, pages: [4, 5] })).toBe(0);
  });

  // The print system can name the same page twice, or send ranges that cross. Each page of the run holds
  // its own labels, so a page is counted once whatever the report says. These cases are the ones the two
  // audits proved wrong before the fix.
  it("counts a page the report names twice only once", () => {
    const job = { id: "a", labels: 42, perPage: [30, 12] };
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [0, 0, 0, 0] })).toBe(30);
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [1, 1, 1, 1] })).toBe(12);
    expect(labelsPrinted(job, { state: "completed", copies: 2, pages: [0, 0, 0, 0] })).toBe(60);
  });

  it("counts overlapping and unsorted ranges without counting a page twice", () => {
    const job = { id: "a", labels: 47, perPage: [30, 12, 5] };
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [0, 1, 1, 2] })).toBe(47);
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [1, 2, 0, 0] })).toBe(47);
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [0, 2, 0, 0] })).toBe(47);
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [0, 1, 1, 1] })).toBe(42);
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [1, 0] })).toBe(0);
  });

  it("never counts more than the run holds, even when every page is named again", () => {
    const job = { id: "a", labels: 30, perPage: [30] };
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [0, 0] })).toBe(30);
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [0, 2147483647, 0, 0] })).toBe(30);
    expect(labelsPrinted(job, { state: "completed", copies: 3, pages: [0, 0, 0, 0] })).toBe(90);
  });

  it("a duplicate of a page outside the run still counts nothing", () => {
    const job = { id: "a", labels: 9, perPage: [9] };
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [4, 5, 4, 5] })).toBe(0);
    expect(labelsPrinted(job, { state: "completed", copies: 1, pages: [-3, -1, -3, -1] })).toBe(0);
  });
});

describe("failed jobs and leaks", () => {
  it("a failed job is not counted, holds its labels for a day, then stops holding", async () => {
    const r = rig();
    await r.print("a", 30);
    r.says.a = "failed";
    await r.tracker.check();
    expect(r.used()).toBe(0);
    expect(r.held()).toBe(30);
    expect(printGate({ used: r.used() + r.held() }, false, 1).allowed).toBe(false);
    r.wait(FAILED_HOLD_MS + 1);
    await r.tracker.check();
    expect(r.held()).toBe(0);
    r.says.a = "completed"; // restarted from the print notification a day later, still counted while followed
    await r.tracker.check();
    expect(r.used()).toBe(30);
  });

  it("a restarted failed job holds again, and counts once if it completes", async () => {
    const r = rig();
    await r.print("a", 5);
    r.says.a = "failed";
    await r.tracker.check();
    r.says.a = "queued";
    await r.tracker.check();
    expect(r.held()).toBe(5);
    r.says.a = "completed";
    await r.tracker.check();
    await r.tracker.check();
    expect(r.used()).toBe(5);
  });

  it("a job unfinished after a week is dropped without counting", async () => {
    const r = rig();
    await r.print("a", 5);
    r.wait(FOLLOW_MS + 1);
    r.says.a = "completed";
    await r.tracker.check();
    expect(r.used()).toBe(0);
    expect(r.held()).toBe(0);
  });

  it("a job saved by the shipped version, with no date or pages, still counts once", async () => {
    const store = new MemoryStore();
    await store.setItem("labelleaf.printjobs.v1", JSON.stringify([{ id: "old", labels: 8 }]));
    const r = rig(store, { old: "completed" });
    await r.tracker.check();
    expect(r.used()).toBe(8);
  });
});

describe("a finished iPhone print", () => {
  it("is counted at once and never followed", () => {
    const counted: number[] = [];
    recordPrint({ kind: "done" }, 9, { count: (n) => counted.push(n), follow: () => expect.fail("followed") });
    expect(counted).toEqual([9]);
  });
});
