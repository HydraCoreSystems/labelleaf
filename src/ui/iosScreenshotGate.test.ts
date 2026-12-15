import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import {
  REQUIRED_CAPTURES,
  difference,
  decodePng,
  gateScreens,
  colourStats,
  parseMinGap,
  runGate,
  screenProblems,
  type Frame,
  type Shot,
} from "../../scripts/screenshot-gate";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, SCREENSHOT CONTENT GATE. These tests make real PNG bytes and framed accessibility
// dumps, and run the same gate the screenshot workflow runs. Five captures: first launch, Settings
// top, Settings scrolled to the plan card, paywall top, paywall scrolled. The gate must require the
// store failure words or real plan words on the paywall, never neither; bind every required word to a
// parsed frame inside the screen and to ink in that frame of the PNG; keep below the fold words out of
// unscrolled rules; fail a prompt, color noise, a mostly blank logo frame, a corrupt or truncated PNG,
// mixed sizes with a manifest, and a minimum gap that is not a plain share. The capture script is run
// against stubs for its bounded settled polling, its dump PNG dump order, and its fatal version checks.
//
// The PNGs here are hand made: 8 bit RGB with filter 0 on every row, flat ground with word like ink,
// which is one format the decoder reads. They are not output from simctl, and the dumps are hand made
// in known idb shapes, not a real idb dump. No OCR is claimed: the sidecar is still trusted for which
// words the ink spells, and that stays named in the gate.

const W = 750;
const H = 1334;

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, body: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(body.length);
  const named = Buffer.concat([Buffer.from(type, "ascii"), body]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(named));
  return Buffer.concat([len, named, crc]);
}

/** A minimal hand made 8 bit RGB PNG with filter 0 on every row. */
function png(
  width: number,
  height: number,
  paint: (x: number, y: number) => [number, number, number],
  header: { color?: number; interlace?: number; depth?: number } = {},
): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      row[1 + x * 3] = r;
      row[2 + x * 3] = g;
      row[3 + x * 3] = b;
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = header.depth ?? 8;
  ihdr[9] = header.color ?? 2;
  ihdr[12] = header.interlace ?? 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const hash = (a: number, b: number, c: number): number => {
  let h = (a * 374761393 + b * 668265263 + c * 2246822519) >>> 0;
  h = ((h ^ (h >> 13)) * 1274126177) >>> 0;
  return (h ^ (h >> 16)) >>> 0;
};

/** A hand made screen: flat cream ground, hairlines, and word like ink, shifted so two screens differ. */
const screenPaint = (shift: number) => (x: number, y: number): [number, number, number] => {
  const yy = y + shift * 17;
  const line = Math.floor(yy / 42);
  const ly = yy % 42;
  if (x >= 32 && x < 718 && ly >= 9 && ly < 25) {
    const cell = Math.floor((x - 32) / 7);
    const h = hash(line + shift * 100, cell, shift);
    if (h % 100 < 70 && (x - 32) % 7 < 5) {
      const s = 18 + (h % 55);
      return [s, s + 9, s + 3];
    }
  }
  if (x >= 24 && x < 726 && yy % 168 < 3) return [217, 208, 184];
  return [246, 241, 230];
};

const made = new Map<string, Buffer>();
function screenPng(shift: number, width = W, height = H): Buffer {
  const key = `${width}x${height}-${shift}`;
  if (!made.has(key)) made.set(key, png(width, height, screenPaint(shift)));
  return made.get(key)!;
}

// Hand made dumps in points, 375 by 667 for the 750 by 1334 PNG, with an application frame and a
// parsed frame on every word. The words are the app copy from src/ui/copy.ts.
type Extra = Record<string, unknown>;
const el = (text: string, y: number, extra: Extra = {}): Extra => ({
  AXLabel: text,
  role: "static text",
  frame: { x: 16, y, width: 343, height: 28 },
  ...extra,
});
const dumpOf = (elements: Extra[], width = 375, height = 667): string =>
  JSON.stringify([
    { AXLabel: "LabelLeaf", role: "application", frame: { x: 0, y: 0, width, height } },
    ...elements,
  ]);

const STORE_DOWN = "The store could not be reached. Your labels and your count are safe. Try again in a moment.";
const PAYWALL_TOP = [el("LabelLeaf Unlimited", 90), el("Every feature works the same, free or not.", 190)];

const A11Y: Record<string, string> = {
  "01-first-launch": dumpOf([el("Your labels", 80), el("Your bench is clear", 220)]),
  "02-settings": dumpOf([el("Your bench", 110), el("Your usual genus", 150)]),
  "02b-settings-plan": dumpOf([el("Your plan", 380), el("See Unlimited plans", 450)]),
  "03-paywall-top": dumpOf([...PAYWALL_TOP, el(STORE_DOWN, 260, { frame: { x: 16, y: 260, width: 343, height: 44 } })]),
  "04-paywall-scrolled": dumpOf([
    el("Restore purchases", 260),
    el("Payment is charged to your Apple Account at confirmation of purchase.", 380),
    el("Manage or cancel any time in your Apple Account settings.", 500),
  ]),
};

function frameOf(name: string, buf: Buffer, a11y: string = A11Y[name] ?? "", a11yAfter: string = a11y): Frame {
  const image = decodePng(buf);
  const stats = colourStats(image);
  const shot: Shot = {
    name,
    width: image.width,
    height: image.height,
    bytes: buf.length,
    sha256: createHash("sha256").update(buf).digest("hex"),
    distinct: stats.distinct,
    topShare: Number(stats.topShare.toFixed(4)),
    flatShare: Number(stats.flatShare.toFixed(4)),
  };
  return { shot, a11y, a11yAfter, image, diffFromPrev: null };
}

function frames(...names: string[]): Frame[] {
  return names.map((n, i) => frameOf(n, screenPng(i)));
}

const FIVE = ["01-first-launch", "02-settings", "02b-settings-plan", "03-paywall-top", "04-paywall-scrolled"];
const one = (name: string, a11y: string, buf: Buffer = screenPng(0)): string[] =>
  gateScreens([frameOf(name, buf, a11y)], { required: [name] });

describe("hand made captures pass", () => {
  it("reads a hand made 8 bit RGB PNG with filter 0 rows", () => {
    const img = decodePng(screenPng(0));
    expect(img.width).toBe(W);
    expect(img.height).toBe(H);
    expect(img.channels).toBe(3);
    expect(img.data.length).toBe(W * H * 3);
  });

  it("names exactly five captures, with the scrolled Settings plan card as its own capture", () => {
    expect(REQUIRED_CAPTURES).toEqual(FIVE);
  });

  it("passes five different hand made screens, each framed inside the screen with ink in its frames", () => {
    expect(gateScreens(frames(...FIVE), { required: FIVE })).toEqual([]);
  });

  it("passes unscrolled Settings with no plan words at all, and the scrolled plan card on its own", () => {
    expect(screenProblems("02-settings", A11Y["02-settings"])).toEqual([]);
    expect(one("02-settings", A11Y["02-settings"])).toEqual([]);
    expect(one("02b-settings-plan", A11Y["02b-settings-plan"])).toEqual([]);
  });

  it("reaches the plan card by scrolling on the smaller fallback iPhone shape, 375 by 667 points", () => {
    const below = dumpOf([el("Your bench", 110), el("Your usual genus", 150), el("Your plan", 720), el("See Unlimited plans", 790)]);
    expect(screenProblems("02-settings", below)).toEqual([]);
    expect(screenProblems("02b-settings-plan", below).length).toBeGreaterThan(0);
    expect(one("02b-settings-plan", dumpOf([el("Your plan", 430), el("See Unlimited plans", 500)]))).toEqual([]);
  });

  it("passes real plan words with no failure card, only under the explicit either or, with no typed price", () => {
    const real = dumpOf([...PAYWALL_TOP, el("Monthly", 260), el("CHF 9 a month", 300), el("Choose Monthly", 350)]);
    expect(one("03-paywall-top", real)).toEqual([]);
  });

  it("parses AXFrame strings and bounds edges, not only frame objects", () => {
    const dump = JSON.stringify([
      { AXLabel: "LabelLeaf", AXRole: "AXApplication application", AXFrame: "{{0, 0}, {375, 667}}" },
      { AXLabel: "Your plan", role: "static text", AXFrame: "{{16, 380}, {343, 28}}" },
      { AXLabel: "See Unlimited plans", role: "button", bounds: { left: 16, top: 450, right: 359, bottom: 478 } },
    ]);
    expect(one("02b-settings-plan", dump)).toEqual([]);
  });

  it("does not trip mustNotShow on hidden or offscreen words underneath", () => {
    const dump = dumpOf([
      el("Your plan", 380),
      el("See Unlimited plans", 450),
      el("LabelLeaf Unlimited", 100, { hidden: true }),
      el("Your bench is clear", 720),
    ]);
    expect(one("02b-settings-plan", dump)).toEqual([]);
  });
});

describe("the paywall is never neither", () => {
  it("fails a spinner only tree", () => {
    const dump = dumpOf([...PAYWALL_TOP, el("", 280, { AXLabel: "In progress", role: "activity indicator" })]);
    expect(one("03-paywall-top", dump).some((p) => p.includes("shows neither the store failure card nor a real store plan"))).toBe(true);
  });

  it("fails the missing plan note on its own", () => {
    const note =
      "The monthly and yearly plan is not available right now, so only part of the offer is shown. Try again later to see all plans.";
    expect(one("03-paywall-top", dumpOf([...PAYWALL_TOP, el(note, 260)])).some((p) => p.includes("shows neither"))).toBe(true);
  });

  it("fails a title with Restore and nothing settled", () => {
    expect(one("03-paywall-top", dumpOf([...PAYWALL_TOP, el("Restore purchases", 320)])).some((p) => p.includes("shows neither"))).toBe(true);
  });

  it("fails store failure words below the fold and offscreen", () => {
    expect(one("03-paywall-top", dumpOf([...PAYWALL_TOP, el(STORE_DOWN, 700)])).some((p) => p.includes("shows neither"))).toBe(true);
    const aside = el(STORE_DOWN, 260, { frame: { x: 400, y: 260, width: 300, height: 44 } });
    expect(one("03-paywall-top", dumpOf([...PAYWALL_TOP, aside])).some((p) => p.includes("shows neither"))).toBe(true);
  });

  it("fails a Choose control with no store price line, and a price line with no Choose control", () => {
    expect(one("03-paywall-top", dumpOf([...PAYWALL_TOP, el("Choose Monthly", 350)])).some((p) => p.includes("shows neither"))).toBe(true);
    expect(one("03-paywall-top", dumpOf([...PAYWALL_TOP, el("store price a month", 300)])).some((p) => p.includes("shows neither"))).toBe(true);
  });
});

describe("identity is bound to frames and pixels", () => {
  it("fails the right words with frames below the fold", () => {
    const dump = dumpOf([el("Your plan", 720), el("See Unlimited plans", 790)]);
    expect(one("02b-settings-plan", dump).some((p) => p.includes("is not the named screen"))).toBe(true);
  });

  it("fails the right words with no frames at all", () => {
    const dump = dumpOf([
      { AXLabel: "Your plan", role: "static text" },
      { AXLabel: "See Unlimited plans", role: "button" },
    ]);
    expect(one("02b-settings-plan", dump).some((p) => p.includes("visible with a plausibly sized frame inside the screen"))).toBe(true);
  });

  it("fails closed on a dump with no screen frame, on loose text, and on an empty dump", () => {
    expect(one("02b-settings-plan", JSON.stringify([el("Your plan", 380)])).some((p) => p.includes("no parseable"))).toBe(true);
    expect(one("02b-settings-plan", "Your plan See Unlimited plans").some((p) => p.includes("not parseable JSON"))).toBe(true);
    expect(one("01-first-launch", "").some((p) => p.includes("no accessibility dump"))).toBe(true);
  });

  it("fails visible wrong screen words, an app error, and a system prompt or alert", () => {
    const wrong = dumpOf([el("Your plan", 380), el("See Unlimited plans", 450), el("Your bench is clear", 100)]);
    expect(one("02b-settings-plan", wrong).some((p) => p.includes('shows "Your bench is clear" on the screen'))).toBe(true);
    const broken = dumpOf([el("Your bench", 110), el("Your usual genus", 150), el("No bundle URL present", 300)]);
    expect(one("02-settings", broken).some((p) => p.includes("shows an app error"))).toBe(true);
    const prompt = dumpOf([el("Your plan", 380), el("See Unlimited plans", 450), el("Don't Allow", 300)]);
    expect(one("02b-settings-plan", prompt).some((p) => p.includes("system prompt or overlay"))).toBe(true);
    const alert = dumpOf([el("Your plan", 380), el("See Unlimited plans", 450), el("Something", 300, { role: "alert" })]);
    expect(one("02b-settings-plan", alert).some((p) => p.includes("alert or dialog"))).toBe(true);
  });

  it("fails when the visible identity changes between the dumps around the PNG, and with no after dump", () => {
    const changed = frameOf("02b-settings-plan", screenPng(0), A11Y["02b-settings-plan"], dumpOf([el("Your plan", 380), el("See Unlimited plans", 470)]));
    expect(gateScreens([changed], { required: ["02b-settings-plan"] }).some((p) => p.includes("changed visible identity"))).toBe(true);
    const missing = { ...frameOf("02b-settings-plan", screenPng(0)), a11yAfter: "" };
    expect(gateScreens([missing], { required: ["02b-settings-plan"] }).some((p) => p.includes("no accessibility dump from after the PNG"))).toBe(true);
  });

  it("fails a mostly blank frame with a logo and a status bar, on the empty required frames", () => {
    const logo = png(W, H, (x, y) =>
      y < 44 ? [30, 40, 32] : x > 295 && x < 455 && y > 560 && y < 720 ? [36, 92, 51] : [246, 241, 230],
    );
    expect(one("01-first-launch", A11Y["01-first-launch"], logo).some((p) => p.includes("no ink in the PNG inside that frame"))).toBe(true);
  });

  it("fails hand made color noise and a color gradient beside a correct sidecar, on flatness", () => {
    const noise = png(W, H, (x, y) => {
      const h = hash(x, y, 9);
      return [h % 256, (h >> 8) % 256, (h >> 16) % 256];
    });
    expect(one("01-first-launch", A11Y["01-first-launch"], noise).some((p) => p.includes("no flat screen ground"))).toBe(true);
    const gradient = png(W, H, (x, y) => [(x * 3) % 256, (y * 5) % 256, (x + y) % 256]);
    expect(one("01-first-launch", A11Y["01-first-launch"], gradient).some((p) => p.includes("no flat screen ground"))).toBe(true);
  });

  it("fails the wrong screen and a capture with no screen identity rule", () => {
    const problems = one("02-settings", A11Y["01-first-launch"]);
    expect(problems.some((p) => p.includes("02-settings is not the named screen"))).toBe(true);
    expect(problems.some((p) => p.includes('02-settings shows "Your bench is clear"'))).toBe(true);
    expect(gateScreens(frames("01-first-launch"), { required: ["05-unknown"] })).toContain("no screen identity rule for 05-unknown");
  });
});

describe("bad hand made captures fail closed", () => {
  it("fails a solid blank screen", () => {
    expect(one("01-first-launch", A11Y["01-first-launch"], png(W, H, () => [246, 241, 230])).some((p) => p.includes("looks blank"))).toBe(true);
  });

  it("fails a capture repeated byte for byte and a scrolled capture that did not move", () => {
    const repeated = [frameOf("01-first-launch", screenPng(0)), frameOf("02-settings", screenPng(0))];
    expect(gateScreens(repeated, { required: ["01-first-launch", "02-settings"] })).toContain(
      "02-settings is byte identical to 01-first-launch",
    );
    const still = [frameOf("03-paywall-top", screenPng(0)), frameOf("04-paywall-scrolled", screenPng(0))];
    expect(gateScreens(still, { required: ["03-paywall-top", "04-paywall-scrolled"] }).some((p) => p.includes("the screen did not move"))).toBe(true);
  });

  it("fails a near identical capture built from real hand made pixels, a clock tick through the difference code", () => {
    const base = screenPaint(0);
    const ticked = png(W, H, (x, y) => (x >= 600 && x < 642 && y >= 10 && y < 26 ? [20, 20, 20] : base(x, y)));
    const gap = difference(decodePng(screenPng(0)), decodePng(ticked));
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(0.01);
    const list = [frameOf("01-first-launch", screenPng(0)), frameOf("02-settings", ticked)];
    expect(gateScreens(list, { required: ["01-first-launch", "02-settings"] }).some((p) => p.includes("the screen did not change"))).toBe(true);
  });

  it("fails a landscape frame that meets every other floor, only for landscape", () => {
    const dump = dumpOf([el("Your labels", 80), el("Your bench is clear", 220)], 800, 700);
    expect(one("01-first-launch", dump, screenPng(0, 1600, 1400))).toEqual(["01-first-launch is not portrait"]);
  });

  it("fails a capture below the iPhone pixel floor and a missing scrolled or plan capture", () => {
    expect(one("01-first-launch", A11Y["01-first-launch"], screenPng(0, 375, 667)).some((p) => p.includes("below the 750x1334 iPhone floor"))).toBe(true);
    const problems = gateScreens(frames("01-first-launch", "02-settings", "03-paywall-top"), { required: FIVE });
    expect(problems).toContain("capture 02b-settings-plan appears 0 times, exactly once is required");
    expect(problems).toContain("capture 04-paywall-scrolled appears 0 times, exactly once is required");
  });

  it("fails closed on a minimum gap of abc, -1, 0, and 2", () => {
    expect(parseMinGap("abc")).toBeNull();
    expect(parseMinGap("-1")).toBeNull();
    expect(parseMinGap("2")).toBeNull();
    expect(parseMinGap("0.01")).toBe(0.01);
    for (const minGap of [Number.NaN, -1, 0, 2]) {
      const problems = gateScreens(frames("01-first-launch"), { required: ["01-first-launch"], minGap });
      expect(problems.some((p) => p.includes("is not a plain share"))).toBe(true);
    }
  });

  it("refuses a bad CRC, a truncated PNG, an unsupported format, and a file that is not a PNG", () => {
    const good = screenPng(0);
    const corrupt = Buffer.from(good);
    corrupt[good.indexOf("IDAT") + 8] ^= 0xff;
    expect(() => decodePng(corrupt)).toThrow(/does not match its CRC/);
    expect(() => decodePng(good.subarray(0, good.length - 30))).toThrow(/truncated PNG/);
    expect(() => decodePng(good.subarray(0, 40))).toThrow(/truncated PNG/);
    expect(() => decodePng(png(64, 64, screenPaint(0), { color: 3 }))).toThrow(/unsupported PNG color type 3/);
    expect(() => decodePng(png(64, 64, screenPaint(0), { interlace: 1 }))).toThrow(/interlaced/);
    expect(() => decodePng(png(64, 64, screenPaint(0), { depth: 16 }))).toThrow(/bit depth 16/);
    expect(() => decodePng(Buffer.from("not a screenshot"))).toThrow(/not a PNG/);
  });

  it("refuses to compare a 3 channel capture with a 4 channel one", () => {
    const a = decodePng(png(64, 64, screenPaint(0)));
    expect(() => difference(a, { ...a, channels: 4 })).toThrow(/cannot compare a 3 channel capture with a 4 channel capture/);
  });
});

describe("the gate command writes a manifest on a clean failure", () => {
  function shotsDir(list: { name: string; buf: Buffer; a11y: string }[]): string {
    const dir = mkdtempSync(join(tmpdir(), "labelleaf-shots-"));
    for (const s of list) {
      writeFileSync(join(dir, `${s.name}.png`), s.buf);
      writeFileSync(join(dir, `${s.name}.a11y.txt`), s.a11y);
      writeFileSync(join(dir, `${s.name}.a11y-after.txt`), s.a11y);
    }
    return dir;
  }

  it("fails mixed sizes cleanly with a manifest and a plain reason, never a crash", () => {
    const dir = shotsDir([
      { name: "01-first-launch", buf: screenPng(0), a11y: A11Y["01-first-launch"] },
      {
        name: "02-settings",
        buf: screenPng(1, 800, 1400),
        a11y: dumpOf([el("Your bench", 110), el("Your usual genus", 150)], 400, 700),
      },
    ]);
    try {
      expect(runGate(["--dir", dir, "--require", "01-first-launch,02-settings"])).toBe(1);
      const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { problems: string[]; captures: unknown[] };
      expect(manifest.captures.length).toBe(2);
      expect(manifest.problems.some((p) => p.includes("different size") || p.includes("different sizes"))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails a word for a minimum gap with a manifest, and passes the five hand made captures by default", () => {
    const dir = shotsDir(FIVE.map((name, i) => ({ name, buf: screenPng(i), a11y: A11Y[name] })));
    try {
      expect(runGate(["--dir", dir, "--min-gap", "abc"])).toBe(1);
      const bad = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { problems: string[] };
      expect(bad.problems.some((p) => p.includes("minimum gap abc is not a plain share"))).toBe(true);
      expect(runGate(["--dir", dir])).toBe(0);
      const good = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { problems: string[]; captures: { name: string }[] };
      expect(good.problems).toEqual([]);
      expect(good.captures.map((c) => c.name)).toEqual(FIVE);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// The capture script against stubs on PATH. The stub npx answers the gate seams, so what is executed
// here is the script itself: bounded polling, the timeout message, fatal versions, swipe sizing from
// the dump screen, and dump PNG dump around every picture. No simulator is claimed.
const SHOTS = join(__dirname, "..", "..", "scripts", "ios-simulator-shots.sh");

const STUBS: Record<string, string> = {
  xcrun: `#!/usr/bin/env bash
case "$*" in
  *launchctl*) echo com.gatheringmoss.labelleaf ;;
  *"simctl io"*"screenshot"*)
    for last in "$@"; do :; done
    echo "png $last" >> "$STUB_LOG"
    printf 'hand made stub png' > "$last"
    ;;
  *) exit 0 ;;
esac
`,
  idb: `#!/usr/bin/env bash
case "$*" in
  --version)
    if [ "$STUB_IDB_VERSION_FAIL" = "1" ]; then echo "stub idb is broken"; exit 3; fi
    echo "idb stub 1.2.3"
    ;;
  *"describe-all"*)
    echo dump >> "$STUB_LOG"
    echo '[{"AXLabel":"stub"}]'
    ;;
  *"swipe"*) echo "swipe $*" >> "$STUB_LOG" ;;
  *) exit 0 ;;
esac
`,
  idb_companion: `#!/usr/bin/env bash
echo "idb_companion stub 4.5.6"
`,
  npx: `#!/usr/bin/env bash
case "$*" in
  *--check-a11y*)
    if [ "$STUB_NEVER_SETTLES" = "1" ]; then echo "stub screen is not settled"; exit 1; fi
    exit 0
    ;;
  *--identity*) echo "stable stub identity" ;;
  *--screen-size*) echo "375 667" ;;
  *) exit 0 ;;
esac
`,
};

function withStubs() {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-capture-"));
  const bin = join(dir, "bin");
  const app = join(dir, "LabelLeaf.app");
  const out = join(dir, "shots");
  mkdirSync(bin);
  mkdirSync(app);
  for (const [name, body] of Object.entries(STUBS)) writeFileSync(join(bin, name), body, { mode: 0o755 });
  return {
    out,
    log: join(dir, "log.txt"),
    run: (env: Record<string, string> = {}) =>
      spawnSync("bash", [SHOTS, app, "STUB-UDID", out], {
        encoding: "utf8",
        timeout: 60_000,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ""}`,
          STUB_LOG: join(dir, "log.txt"),
          LABELLEAF_SHOTS_POLL_SLEEP: "0",
          ...env,
        },
      }),
    clean: () => rmSync(dir, { recursive: true, force: true }),
  };
}

describe("the capture script, stub executed", () => {
  it("takes five captures dump PNG dump, sizes swipes to the smaller screen, and records exact versions", () => {
    const stub = withStubs();
    try {
      const result = stub.run();
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain("captured 5 screens");
      for (const name of FIVE) {
        expect(existsSync(join(stub.out, `${name}.png`))).toBe(true);
        expect(existsSync(join(stub.out, `${name}.a11y.txt`))).toBe(true);
        expect(existsSync(join(stub.out, `${name}.a11y-after.txt`))).toBe(true);
      }
      const lines = readFileSync(stub.log, "utf8").trim().split("\n");
      const pictures = lines.flatMap((line, i) => (line.startsWith("png ") ? [i] : []));
      expect(pictures.length).toBe(5);
      for (const i of pictures) {
        expect(lines[i - 1]).toBe("dump");
        expect(lines[i + 1]).toBe("dump");
      }
      // 375 by 667 points: the finger stays inside the smaller iPhone, never at a guessed 700.
      expect(lines.some((l) => l.includes("swipe") && l.includes("187 520 187 200"))).toBe(true);
      const versions = readFileSync(join(stub.out, "idb-versions.txt"), "utf8");
      expect(versions).toContain("idb stub 1.2.3");
      expect(versions).toContain("idb_companion stub 4.5.6");
      expect(versions).toContain("unpinned");
    } finally {
      stub.clean();
    }
  });

  it("fails closed with a plain message when a screen never settles inside the bound", () => {
    const stub = withStubs();
    try {
      const result = stub.run({ STUB_NEVER_SETTLES: "1", LABELLEAF_SHOTS_POLL_ATTEMPTS: "2" });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("did not settle as 01-first-launch after 2 bounded polls");
      expect(result.stderr).toContain("No capture was taken of an unsettled screen");
      expect(result.stderr).toContain("stub screen is not settled");
      expect(existsSync(join(stub.out, "01-first-launch.png"))).toBe(false);
    } finally {
      stub.clean();
    }
  });

  it("fails closed when an idb version command fails", () => {
    const stub = withStubs();
    try {
      const result = stub.run({ STUB_IDB_VERSION_FAIL: "1" });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("idb --version failed");
    } finally {
      stub.clean();
    }
  });
});
