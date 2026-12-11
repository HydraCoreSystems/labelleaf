import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ OS: "android" }));
const seen = vi.hoisted(() => ({
  printed: [] as { uri: string }[],
  written: [] as unknown[],
  jobs: [] as string[][],
  nativeLookups: 0,
  cancelOnIphone: false,
}));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo-print", () => ({
  printAsync: async (o: { uri: string }) => {
    seen.printed.push(o);
    if (seen.cancelOnIphone) throw new Error("Printing did not complete");
  },
}));
vi.mock("expo", () => ({
  requireNativeModule: () => {
    seen.nativeLookups += 1;
    return {
      print: async (uri: string, name: string) => {
        seen.jobs.push([uri, name]);
        return "job-1";
      },
      state: async () => ({ state: "created" }),
    };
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

import { printPdf } from "./output";

const bytes = Uint8Array.from([37, 80, 68, 70]);

beforeEach(() => {
  seen.printed.length = 0;
  seen.written.length = 0;
  seen.jobs.length = 0;
  seen.nativeLookups = 0;
  seen.cancelOnIphone = false;
});

describe("the print path", () => {
  it("on Android prints a cache file through the job module and hands back the job, counting nothing yet", async () => {
    platform.OS = "android";
    const result = await printPdf(bytes, [30, 12]);
    expect(result).toEqual({ kind: "job", jobId: "job-1", perPage: [30, 12] });
    expect(seen.written).toEqual([bytes]);
    expect(seen.jobs).toHaveLength(1);
    expect(seen.jobs[0][0]).toMatch(/^file:\/\/\/cache\/labelleaf-labels-\d+-[a-z0-9]+\.pdf$/);
    expect(seen.jobs[0][1]).toBe("LabelLeaf labels");
    expect(seen.printed).toEqual([]);
  });

  it("gives every Android job its own file, so a waiting job's file is never replaced", async () => {
    platform.OS = "android";
    await printPdf(bytes);
    await printPdf(bytes);
    expect(new Set(seen.jobs.map((j) => j[0])).size).toBe(2);
  });

  it("on an iPhone is unchanged: the data address through expo-print, done when it returns", async () => {
    platform.OS = "ios";
    expect(await printPdf(bytes)).toEqual({ kind: "done" });
    expect(seen.printed).toEqual([{ uri: "data:application/pdf;base64,JVBERg==" }]);
    expect(seen.written).toEqual([]);
    expect(seen.nativeLookups).toBe(0);
  });

  it("on an iPhone still throws on cancel, so the screen never reaches the count", async () => {
    platform.OS = "ios";
    seen.cancelOnIphone = true;
    await expect(printPdf(bytes)).rejects.toThrow();
  });
});
