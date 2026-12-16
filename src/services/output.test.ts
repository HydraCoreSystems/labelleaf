import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ OS: "android" }));
const seen = vi.hoisted(() => ({
  iosPrints: [] as [string, boolean][],
  written: [] as unknown[],
  jobs: [] as string[][],
  nativeLookups: 0,
  iosOutcome: "done" as "done" | "cancel" | "error" | "missingModule" | "missingFunction",
}));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo", () => ({
  requireNativeModule: (name: string) => {
    seen.nativeLookups += 1;
    if (seen.iosOutcome === "missingModule") throw new Error(`Cannot find native module '${name}'`);
    const mod: Record<string, unknown> = {
      print: async (uri: string, jobName: string) => {
        seen.jobs.push([uri, jobName]);
        return "job-1";
      },
      state: async () => ({ state: "created" }),
    };
    if (seen.iosOutcome !== "missingFunction") {
      mod.printPdfAsync = async (uri: string, restrictControls: boolean) => {
        seen.iosPrints.push([uri, restrictControls]);
        if (seen.iosOutcome === "cancel") throw new Error("Printing did not complete");
        if (seen.iosOutcome === "error") throw new Error("Printing job encountered an error");
      };
    }
    return mod;
  },
}));
vi.mock("expo-sharing", () => ({ shareAsync: async () => undefined }));
vi.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache" },
  File: class {
    uri: string;
    constructor(dir: string, name: string) {
      this.uri = `${dir}/${name}`;
    }
    create() {}
    async write(data: unknown) {
      seen.written.push(data);
    }
  },
}));

import { addLabels, printGate, type Counter } from "../core/counter";
import { recordPrint } from "../core/printJobs";
import { printPdf } from "./output";

const bytes = Uint8Array.from([37, 80, 68, 70]);

beforeEach(() => {
  seen.iosPrints.length = 0;
  seen.written.length = 0;
  seen.jobs.length = 0;
  seen.nativeLookups = 0;
  seen.iosOutcome = "done";
});

/** The screen's own shape: print, then record only what the print handed back. A throw records nothing. */
async function printAndCount(counter: Counter, labels: number, countedFree: boolean): Promise<Counter> {
  const result = await printPdf(bytes, { perPage: [labels], countedFree });
  let next = counter;
  recordPrint(result, labels, { count: (n) => (next = addLabels(next, n)), follow: () => undefined });
  return next;
}

describe("the print path", () => {
  it("on Android prints a cache file through the job module and hands back the job, counting nothing yet", async () => {
    platform.OS = "android";
    const result = await printPdf(bytes, { perPage: [30, 12], countedFree: true });
    expect(result).toEqual({ kind: "job", jobId: "job-1", perPage: [30, 12] });
    expect(seen.written).toEqual([bytes]);
    expect(seen.jobs).toHaveLength(1);
    expect(seen.jobs[0][0]).toMatch(/^file:\/\/\/cache\/labelleaf-labels-\d+-[a-z0-9]+\.pdf$/);
    expect(seen.jobs[0][1]).toBe("LabelLeaf labels");
    expect(seen.iosPrints).toEqual([]);
  });

  it("gives every Android job its own file, so a waiting job's file is never replaced", async () => {
    platform.OS = "android";
    await printPdf(bytes, { countedFree: true });
    await printPdf(bytes, { countedFree: false });
    expect(new Set(seen.jobs.map((j) => j[0])).size).toBe(2);
  });

  it("on an iPhone sends a counted free run to the local module restricted, done when it returns", async () => {
    platform.OS = "ios";
    expect(await printPdf(bytes, { perPage: [30], countedFree: true })).toEqual({ kind: "done" });
    expect(seen.iosPrints).toEqual([["data:application/pdf;base64,JVBERg==", true]]);
    expect(seen.written).toEqual([]);
    expect(seen.jobs).toEqual([]);
  });

  it("on an iPhone sends a paid run and calibration unrestricted", async () => {
    platform.OS = "ios";
    await printPdf(bytes, { perPage: [30, 30], countedFree: false });
    await printPdf(bytes, { countedFree: false });
    expect(seen.iosPrints.map((p) => p[1])).toEqual([false, false]);
  });

  it("counts a finished free iPhone run once: 30 labels is 30, and the gate then closes", async () => {
    platform.OS = "ios";
    expect(printGate({ used: 0 }, false, 30)).toEqual({ allowed: true });
    const after = await printAndCount({ used: 0 }, 30, true);
    expect(after).toEqual({ used: 30 });
    expect(seen.iosPrints).toHaveLength(1);
    expect(seen.iosPrints[0][1]).toBe(true);
    expect(printGate(after, false, 1)).toEqual({ allowed: false, left: 0, needed: 1 });
  });

  it("counts the last free label once and no more", async () => {
    platform.OS = "ios";
    expect(printGate({ used: 29 }, false, 1)).toEqual({ allowed: true });
    expect(printGate({ used: 29 }, false, 2)).toEqual({ allowed: false, left: 1, needed: 2 });
    expect(await printAndCount({ used: 29 }, 1, true)).toEqual({ used: 30 });
  });

  it("on an iPhone throws on cancel and on error, so the count is never reached", async () => {
    platform.OS = "ios";
    for (const outcome of ["cancel", "error"] as const) {
      seen.iosOutcome = outcome;
      let counter: Counter = { used: 7 };
      await expect(
        printAndCount(counter, 30, true).then((c) => (counter = c))
      ).rejects.toThrow();
      expect(counter).toEqual({ used: 7 });
    }
  });

  it("fails closed when the native module or its print function is missing, with no other dialog", async () => {
    platform.OS = "ios";
    for (const outcome of ["missingModule", "missingFunction"] as const) {
      seen.iosOutcome = outcome;
      seen.iosPrints.length = 0;
      let counter: Counter = { used: 0 };
      await expect(
        printAndCount(counter, 30, true).then((c) => (counter = c))
      ).rejects.toThrow();
      expect(counter).toEqual({ used: 0 });
      expect(seen.iosPrints).toEqual([]);
      expect(seen.jobs).toEqual([]);
      expect(seen.written).toEqual([]);
    }
  });

  it("refuses a platform with no LabelLeaf print module instead of guessing", async () => {
    platform.OS = "web";
    await expect(printPdf(bytes, { countedFree: true })).rejects.toThrow(/not available/);
    expect(seen.nativeLookups).toBe(0);
  });
});
