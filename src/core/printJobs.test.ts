import { describe, expect, it } from "vitest";
import { MemoryStore } from "../storage/storage";
import { addLabels, printGate, type Counter } from "./counter";
import { createPrintTracker, recordPrint, type PrintJobState } from "./printJobs";

/** A print system whose job states the test sets, wired to a real counter the way the app wires it. */
function rig(store = new MemoryStore(), states: Record<string, PrintJobState | "error"> = {}) {
  let counter: Counter = { used: 0 };
  let held = 0;
  const tracker = createPrintTracker({
    store,
    stateOf: async (id) => {
      const s = states[id] ?? "unknown";
      if (s === "error") throw new Error("no answer");
      return s;
    },
    onCompleted: (n) => (counter = addLabels(counter, n)),
    onHeld: (n) => (held = n),
  });
  const print = async (jobId: string, labels: number) => {
    states[jobId] ??= "created";
    recordPrint({ kind: "job", jobId }, labels, { count: () => expect.fail("an Android job was counted at once"), follow: (id, n) => void tracker.follow(id, n) });
    await tracker.check();
  };
  return { store, states, tracker, print, used: () => counter.used, held: () => held };
}

describe("an Android print job", () => {
  it("deducts when it completes, once", async () => {
    const r = rig();
    await r.print("a", 12);
    for (const s of ["queued", "started", "blocked"] as const) {
      r.states.a = s;
      await r.tracker.check();
      expect(r.used()).toBe(0);
    }
    r.states.a = "completed";
    await Promise.all([r.tracker.check(), r.tracker.check()]);
    await r.tracker.check();
    expect(r.used()).toBe(12);
    expect(r.held()).toBe(0);
  });

  it("does not deduct when cancelled in the dialog", async () => {
    const r = rig();
    await r.print("a", 12);
    r.states.a = "cancelled";
    await r.tracker.check();
    expect(r.used()).toBe(0);
    expect(r.held()).toBe(0);
  });

  it("does not deduct when cancelled after Print was pressed", async () => {
    const r = rig();
    await r.print("a", 12);
    r.states.a = "queued";
    await r.tracker.check();
    r.states.a = "cancelled";
    await r.tracker.check();
    r.states.a = "completed"; // a job once cancelled is no longer followed
    await r.tracker.check();
    expect(r.used()).toBe(0);
  });

  it("does not deduct a failed job, and deducts it if restarted and completed", async () => {
    const r = rig();
    await r.print("a", 5);
    r.states.a = "failed";
    await r.tracker.check();
    expect(r.used()).toBe(0);
    expect(r.held()).toBe(0);
    r.states.a = "completed";
    await r.tracker.check();
    expect(r.used()).toBe(5);
  });

  it("does not deduct a job the phone can no longer find", async () => {
    const r = rig();
    await r.print("a", 5);
    delete r.states.a;
    await r.tracker.check();
    expect(r.used()).toBe(0);
    expect(r.held()).toBe(0);
  });

  it("keeps asking when there is no answer", async () => {
    const r = rig();
    await r.print("a", 5);
    r.states.a = "error";
    await r.tracker.check();
    r.states.a = "completed";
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
    r.states.a = "cancelled";
    await r.tracker.check();
    expect(printGate({ used: r.used() + r.held() }, false, 30).allowed).toBe(true);
  });

  it("deducts only the completed one of two jobs", async () => {
    const r = rig();
    await r.print("a", 3);
    await r.print("b", 4);
    r.states.a = "cancelled";
    r.states.b = "completed";
    await r.tracker.check();
    expect(r.used()).toBe(4);
  });
});

describe("a finished iPhone print", () => {
  it("is counted at once and never followed", () => {
    const counted: number[] = [];
    recordPrint({ kind: "done" }, 9, { count: (n) => counted.push(n), follow: () => expect.fail("followed") });
    expect(counted).toEqual([9]);
  });
});
