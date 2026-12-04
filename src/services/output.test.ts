import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ OS: "android" }));
const seen = vi.hoisted(() => ({ printed: [] as { uri: string }[], written: [] as unknown[] }));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo-print", () => ({ printAsync: async (o: { uri: string }) => void seen.printed.push(o) }));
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
});

describe("the print path", () => {
  it("prints from a cache file on Android", async () => {
    platform.OS = "android";
    await printPdf(bytes);
    expect(seen.written).toEqual([bytes]);
    expect(seen.printed).toEqual([{ uri: "file:///cache/labelleaf-labels.pdf" }]);
  });

  it("keeps the data address on an iPhone", async () => {
    platform.OS = "ios";
    await printPdf(bytes);
    expect(seen.written).toEqual([]);
    expect(seen.printed).toEqual([{ uri: "data:application/pdf;base64,JVBERg==" }]);
  });
});
