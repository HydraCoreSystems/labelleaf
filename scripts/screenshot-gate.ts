// Screenshot content gate for the iPhone simulator captures.
//
// Usage:
//   npx tsx scripts/screenshot-gate.ts --dir shots \
//     [--require 01-first-launch,02-settings,02b-settings-plan,03-paywall-top,04-paywall-scrolled] \
//     [--min-gap 0.01] [--report shots/manifest.json]
//   npx tsx scripts/screenshot-gate.ts --check-a11y 03-paywall-top shots/poll.a11y.txt
//   npx tsx scripts/screenshot-gate.ts --screen-size shots/poll.a11y.txt
//   npx tsx scripts/screenshot-gate.ts --identity shots/poll.a11y.txt
//
// Five captures, in order: 01-first-launch, 02-settings (top, unscrolled), 02b-settings-plan
// (Settings scrolled to the plan card), 03-paywall-top, 04-paywall-scrolled. The scrolled Settings
// capture is its own capture because the plan card is the fourth card and no unscrolled rule may
// require words below the fold.
//
// Rules, all fail closed:
//   * every required name is present exactly once, and every required name has a screen identity rule;
//   * each capture is identified from the accessibility dumps taken right before and right after the
//     PNG (`<name>.a11y.txt` and `<name>.a11y-after.txt`). The dumps are parsed as JSON, never searched
//     as loose text. A dump with no parseable screen frame fails closed. Every required group must sit
//     on its own distinct element, distinct frame, and distinct words, never one conglomerate
//     label or copies of it, and an element matching another required group satisfies neither.
//     Its plausibly sized parsed frame lies fully inside that screen, so words below the fold,
//     offscreen, hidden (on the element, on any ancestor, by a boolean, string, or numeric hidden
//     flag, or by a stated opacity or alpha below this app's own disabled style), one point
//     tall, full screen, or with
//     no frame satisfy nothing. Words that prove another screen count only when their frame is
//     actually visible, so a hidden or offscreen screen underneath cannot trip them. A non hidden
//     system prompt, alert, or app error fails closed whatever its frame, frameless, zero size,
//     or offscreen included. The two dumps around the PNG must carry the same visible identity, screen frame
//     included, and both dump shapes must agree with the PNG. That proves the tree did not change
//     across the picture and catches a change that stays for the second dump. It does not catch a
//     picture only overlay present for the PNG and gone by the second dump, and nothing here claims
//     it does: with no OCR, a person looking at the real captures stays a named residual;
//   * the paywall top must show the store failure words or the plan shape only a store answer
//     renders in this app (a Choose control and a currency shaped amount in place; shape only,
//     not store proof), never neither and never a typed price. A spinner, a missing plan note on its own, and a title
//     with Restore all fail;
//   * the pixels inside every required element frame must carry real ink against that frame's own
//     ground, the frame as a whole must not be blank, and it must hold the flat areas a real screen
//     holds. A mostly blank frame with a logo and a status bar fails on the empty required frames, and
//     color noise or a color gradient fails on flatness;
//   * every capture is portrait, at least an iPhone's pixels wide and tall, and above a size floor;
//   * every capture after the first differs from the one before it by at least the minimum gap, read
//     from the real pixels here. A scrolled capture must move, so an unscrolled screen cannot stand
//     in for a scrolled one. A minimum gap that is not a plain share fails closed;
//   * no two captures with different names may be byte identical;
//   * PNG chunks are checked against their CRCs, and a corrupt, truncated, or unsupported PNG fails
//     closed. Mixed sizes or mixed pixel formats are clean gate failures with a manifest, not a crash.
//
// What this still does not prove, stated plainly: there is no OCR here. The accessibility sidecar is
// still trusted for which words the ink spells, once the words carry frames inside the screen and the
// pixels in those frames carry ink on flat ground. A hand made picture with flat ground and ink in
// exactly the right frames, beside a correct sidecar, is unproved by this gate. The real idb dump
// shape, the simctl PNG format, and a person looking at real captures stay residuals until a real run.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

let digitMap: Map<string, string> | null = null;
/**
 * Decimal digits in any numbering system the runtime knows, fullwidth included, read as
 * the digits they are, with the Arabic decimal and thousands separators read as theirs.
 * A store price in Arabic Indic or Devanagari digits is a price; a digit block neither
 * the runtime nor this list knows still false fails in the safe direction.
 */
function plainDigits(text: string): string {
  if (!digitMap) {
    digitMap = new Map();
    try {
      for (const system of Intl.supportedValuesOf("numberingSystem")) {
        const format = new Intl.NumberFormat(`en-u-nu-${system}`, { useGrouping: false });
        for (let d = 0; d <= 9; d++) {
          const glyph = format.format(d);
          if ([...glyph].length === 1 && !digitMap.has(glyph)) digitMap.set(glyph, String(d));
        }
      }
    } catch {
      // No runtime list: the named blocks below still read.
    }
    for (const zero of [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0e50, 0xff10]) {
      for (let d = 0; d <= 9; d++) digitMap.set(String.fromCodePoint(zero + d), String(d));
    }
  }
  return [...text.replace(/\u066b/g, ".").replace(/\u066c/g, ",")]
    .map((ch) => digitMap!.get(ch) ?? ch)
    .join("");
}

export interface Image {
  width: number;
  height: number;
  channels: number;
  data: Buffer;
}

export interface Shot {
  name: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  /** Distinct colors after quantizing each channel to 6 bits, over the sampled pixels. */
  distinct: number;
  /** Share of the sampled pixels that hold the most common color. */
  topShare: number;
  /** Share of sampled pixel pairs 8 pixels apart that hold near enough the same color. Real screens are flat. */
  flatShare: number;
}

export interface Frame {
  shot: Shot;
  /** The accessibility dump taken right before the PNG. Its framed words identify the screen. */
  a11y: string;
  /** The accessibility dump taken right after the PNG. It must carry the same visible identity. */
  a11yAfter?: string;
  /** The decoded PNG pixels. Required by the gate: identity is bound to ink in the named frames. */
  image?: Image;
  /** Share of sampled pixels that differ from the previous capture, for the manifest. The gate rereads the pixels. */
  diffFromPrev: number | null;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One named capture: the words that must be visible on it, and the words that prove it is another screen. */
export interface ScreenRule {
  name: string;
  /** Each entry is a group: at least one word in the group must be visible with a frame inside the screen. */
  mustShow: string[][];
  /** When set, at least one whole alternative must be visible. Never neither. */
  oneOf?: { label: string; groups: string[][] }[];
  mustNotShow: string[];
}

/** The exact capture list, five captures, in the order a person reaches them. */
export const REQUIRED_CAPTURES = [
  "01-first-launch",
  "02-settings",
  "02b-settings-plan",
  "03-paywall-top",
  "04-paywall-scrolled",
];

/**
 * The five screens this workflow promises. The words come from the app's own copy in src/ui/copy.ts:
 * the queue screen, the top of Settings, the Settings plan card, the paywall, and the paywall's
 * restore and legal lines. No unscrolled rule names a word below the fold. The paywall top carries
 * the explicit either or: the store failure card words ("The store could not be reached"), or real
 * plan words only a real store answer renders, a Choose control for a named plan beside the store's
 * own price line ending in "a month" or "a year". No price is typed here, and the missing plan note
 * ("plan is not available right now") holds neither alternative.
 */
export const SCREEN_RULES: ScreenRule[] = [
  {
    name: "01-first-launch",
    mustShow: [["Your labels"], ["Your bench is clear"]],
    mustNotShow: ["Your usual genus", "LabelLeaf Unlimited"],
  },
  {
    name: "02-settings",
    mustShow: [["Your bench"], ["Your usual genus"]],
    mustNotShow: ["LabelLeaf Unlimited", "Your bench is clear"],
  },
  {
    name: "02b-settings-plan",
    mustShow: [["Your plan"], ["See Unlimited plans"]],
    mustNotShow: ["LabelLeaf Unlimited", "Your bench is clear"],
  },
  {
    name: "03-paywall-top",
    mustShow: [["LabelLeaf Unlimited"], ["Every feature works the same"]],
    oneOf: [
      { label: "the store failure card", groups: [["The store could not be reached"]] },
      // Paired, never crossed: a monthly control beside only a yearly price, or the
      // reverse, is no settled plan this gate can name.
      { label: "a real store plan (monthly)", groups: [["Choose Monthly"], ["a month"]] },
      { label: "a real store plan (yearly)", groups: [["Choose Yearly"], ["a year"]] },
    ],
    mustNotShow: ["Your usual genus", "Your bench is clear"],
  },
  {
    // Paywall specific, from the legal block at the foot of src/app/paywall.tsx: two distinct terms
    // lines that only the paywall renders. Restore purchases is not identity here, because the
    // Settings plan card renders it too, and the Settings plan card words are forbidden outright.
    // Bounded swipes reach the foot of the scroll, where both terms lines sit together.
    name: "04-paywall-scrolled",
    mustShow: [
      ["Payment is charged to your Apple Account"],
      ["Manage or cancel any time in your Apple Account settings"],
    ],
    mustNotShow: ["Your usual genus", "Your bench is clear", "Your plan", "See Unlimited plans"],
  },
];

/** Strings only an app error screen or a broken bundle shows. */
export const ERROR_MARKERS = [
  "No bundle URL present",
  "Unhandled JS Exception",
  "Invariant Violation",
  "Could not connect to development server",
];

/** Strings a system prompt or overlay shows. None of them is app copy, so a visible one fails the capture. */
export const PROMPT_MARKERS = [
  "Would Like to Access",
  "Would Like to Send You Notifications",
  "Don't Allow",
  "Don’t Allow",
  "Allow While Using App",
  "Sign in to your Apple Account",
  "Low Battery",
  "Software Update Available",
  "Trust This Computer",
];

export interface GateOptions {
  required: string[];
  minWidth?: number;
  minHeight?: number;
  minBytes?: number;
  minGap?: number;
  rules?: ScreenRule[];
}

/**
 * A minimum gap is a share of the sampled pixels: above zero and no more than half the screen.
 * Anything else, a word, a negative, NaN, or an absurd share, is null and fails closed instead of
 * making the move rule vacuous.
 */
export function parseMinGap(raw: string | number | undefined): number | null {
  if (raw === undefined) return 0.01;
  if (typeof raw === "string" && !/^\d+(\.\d+)?$/.test(raw.trim())) return null;
  const value = typeof raw === "string" ? Number(raw.trim()) : raw;
  return Number.isFinite(value) && value > 0 && value <= 0.5 ? value : null;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Decode a non interlaced 8 bit PNG, checking every chunk CRC. A corrupt chunk, a truncated file,
 * a missing end, or an unsupported format fails closed. What simctl really writes stays a residual
 * until a real capture.
 */
export function decodePng(buf: Buffer): Image {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length < 8 || signature.some((b, i) => buf[i] !== b)) throw new Error("not a PNG");
  let off = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  let interlace = 0;
  let sawHeader = false;
  let sawEnd = false;
  const idat: Buffer[] = [];
  while (off < buf.length) {
    if (off + 8 > buf.length) throw new Error("truncated PNG: a chunk header is cut off");
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    if (off + 12 + len > buf.length) throw new Error(`truncated PNG: chunk ${type} is cut off`);
    const body = buf.subarray(off + 8, off + 8 + len);
    const stated = buf.readUInt32BE(off + 8 + len);
    if (crc32(buf.subarray(off + 4, off + 8 + len)) !== stated) {
      throw new Error(`corrupt PNG: chunk ${type} does not match its CRC`);
    }
    if (!sawHeader && type !== "IHDR") throw new Error(`unsupported PNG: first chunk is ${type}, not IHDR`);
    if (type === "IHDR") {
      if (sawHeader) throw new Error("unsupported PNG: two IHDR chunks");
      if (len !== 13) throw new Error("unsupported PNG: IHDR is not 13 bytes");
      sawHeader = true;
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8];
      color = body[9];
      if (body[10] !== 0 || body[11] !== 0) throw new Error("unsupported PNG compression or filter method");
      interlace = body[12];
    } else if (type === "IDAT") {
      idat.push(body);
    } else if (type === "IEND") {
      sawEnd = true;
      off += 12 + len;
      break;
    }
    off += 12 + len;
  }
  if (!sawHeader) throw new Error("truncated PNG: no IHDR chunk");
  if (!sawEnd) throw new Error("truncated PNG: no IEND chunk");
  if (off !== buf.length) throw new Error("unsupported PNG: bytes follow the IEND chunk");
  if (width === 0 || height === 0 || width > 20_000 || height > 20_000) {
    throw new Error(`unsupported PNG size ${width}x${height}`);
  }
  if (depth !== 8) throw new Error(`unsupported PNG bit depth ${depth}`);
  if (interlace !== 0) throw new Error("interlaced PNG is not supported");
  const channels = color === 2 ? 3 : color === 6 ? 4 : color === 0 ? 1 : color === 4 ? 2 : 0;
  if (!channels) throw new Error(`unsupported PNG color type ${color}`);
  if (idat.length === 0) throw new Error("truncated PNG: no IDAT chunk");
  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch {
    throw new Error("corrupt or truncated PNG: the pixel data does not inflate");
  }
  const stride = width * channels;
  if (raw.length !== height * (stride + 1)) throw new Error("truncated PNG data: the rows do not fill the stated size");
  const data = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = data.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (f !== 0) throw new Error(`unsupported PNG filter ${f}`);
      cur[x] = v & 0xff;
    }
    prev = cur;
  }
  return { width, height, channels, data };
}

const sampleStep = (img: Image) => Math.max(1, Math.floor(Math.sqrt((img.width * img.height) / 25_000)));

export function colourStats(img: Image): { distinct: number; topShare: number; flatShare: number } {
  const step = sampleStep(img);
  const counts = new Map<string, number>();
  let sampled = 0;
  let pairs = 0;
  let flat = 0;
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      const i = (y * img.width + x) * img.channels;
      const key =
        img.channels >= 3
          ? `${img.data[i] >> 2},${img.data[i + 1] >> 2},${img.data[i + 2] >> 2}`
          : `${img.data[i] >> 2}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      sampled += 1;
      if (x + 8 < img.width) {
        const j = (y * img.width + x + 8) * img.channels;
        let apart = 0;
        for (let k = 0; k < Math.min(img.channels, 3); k++) apart = Math.max(apart, Math.abs(img.data[i + k] - img.data[j + k]));
        pairs += 1;
        if (apart <= 6) flat += 1;
      }
    }
  }
  let top = 0;
  for (const n of counts.values()) if (n > top) top = n;
  return { distinct: counts.size, topShare: sampled ? top / sampled : 1, flatShare: pairs ? flat / pairs : 0 };
}

/** Share of sampled pixels that differ between two images of the same size and pixel format. */
export function difference(a: Image, b: Image): number {
  if (a.width !== b.width || a.height !== b.height) throw new Error("the two captures have different sizes");
  if (a.channels !== b.channels) {
    throw new Error(`cannot compare a ${a.channels} channel capture with a ${b.channels} channel capture`);
  }
  const step = sampleStep(a);
  let sampled = 0;
  let changed = 0;
  for (let y = 0; y < a.height; y += step) {
    for (let x = 0; x < a.width; x += step) {
      const i = (y * a.width + x) * a.channels;
      let moved = false;
      for (let k = 0; k < a.channels; k++) {
        if (Math.abs(a.data[i + k] - b.data[i + k]) > 6) moved = true;
      }
      if (moved) changed += 1;
      sampled += 1;
    }
  }
  return sampled ? changed / sampled : 0;
}

// Accessibility dump parsing. idb describe-all prints JSON elements carrying labels and frames, but the
// exact field names on the stated runner are unproved, so the parser reads the known shapes (a frame
// object, an AXFrame string like "{{16, 100}, {300, 44}}", bounds, origin and size, edges) and fails
// closed on anything it cannot parse. A dump it cannot read is never searched as loose text.

export interface A11yElement {
  texts: string[];
  role: string;
  frame: Rect | null;
  hidden: boolean;
}

export interface ParsedA11y {
  screen: Rect | null;
  elements: A11yElement[];
  problems: string[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const asNumber = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null;

function rectOf(x: number | null, y: number | null, width: number | null, height: number | null): Rect | null {
  if (x === null || y === null || width === null || height === null) return null;
  return { x, y, width, height };
}

/** One frame value in any known shape, or null when it cannot be read as a frame. */
export function parseRect(value: unknown): Rect | null {
  if (typeof value === "string") {
    const found = value.match(/-?\d+(\.\d+)?/g);
    if (!found || found.length !== 4) return null;
    const [x, y, width, height] = found.map(Number);
    return rectOf(x, y, width, height);
  }
  if (Array.isArray(value)) {
    if (value.length !== 4) return null;
    const [x, y, width, height] = value.map(asNumber);
    return rectOf(x, y, width, height);
  }
  if (!isRecord(value)) return null;
  if (isRecord(value.origin) && isRecord(value.size)) {
    return rectOf(asNumber(value.origin.x), asNumber(value.origin.y), asNumber(value.size.width), asNumber(value.size.height));
  }
  const direct = rectOf(
    asNumber(value.x ?? value.left),
    asNumber(value.y ?? value.top),
    asNumber(value.width ?? value.w),
    asNumber(value.height ?? value.h),
  );
  if (direct) return direct;
  const left = asNumber(value.left ?? value.minX);
  const top = asNumber(value.top ?? value.minY);
  const right = asNumber(value.right ?? value.maxX);
  const bottom = asNumber(value.bottom ?? value.maxY);
  if (left !== null && top !== null && right !== null && bottom !== null) {
    return { x: left, y: top, width: right - left, height: bottom - top };
  }
  return null;
}

const TEXT_KEYS = ["AXLabel", "AXValue", "AXTitle", "label", "value", "title", "name", "text", "accessibilityLabel"];
const ROLE_KEYS = ["role", "AXRole", "type", "elementType", "class", "AXRoleDescription"];
const FRAME_KEYS = ["frame", "AXFrame", "bounds", "rect", "accessibilityFrame", "frameInScreen"];

/**
 * Hidden stated on one node. Flags read in every shape a dump can state them, boolean, numeric,
 * or string (`hidden: "true"`, `AXHidden: 1`), because a string true is not a visible element.
 * A stated opacity or alpha below 0.44, or above one, is not clearly visible either: 0.01
 * satisfies nothing. The floor is this app's own disabled style, 0.45 in src/ui/components.tsx,
 * less a rounding hair, and the tradeoff is plain: a required control the app itself renders
 * disabled at 0.45 is on the screen and must not false fail, while anything dimmer than the
 * dimmest thing this app renders satisfies nothing. The real dump may state no opacity at
 * all; that shape stays a residual, and this rule only bites a value the dump itself states.
 */
function hiddenNode(node: Record<string, unknown>): boolean {
  const truthy = (v: unknown): boolean =>
    v === true || v === 1 || (typeof v === "string" && /^(true|yes|1)$/i.test(v.trim()));
  const falsy = (v: unknown): boolean =>
    v === false || v === 0 || (typeof v === "string" && /^(false|no|0)$/i.test(v.trim()));
  const dim = (v: unknown): boolean => {
    const n = asNumber(v);
    return n !== null && (n < 0.44 || n > 1);
  };
  return (
    truthy(node.hidden) ||
    truthy(node.isHidden) ||
    truthy(node.AXHidden) ||
    truthy(node.axHidden) ||
    truthy(node.accessibilityElementsHidden) ||
    falsy(node.visible) ||
    falsy(node.isVisible) ||
    falsy(node.AXVisible) ||
    dim(node.opacity) ||
    dim(node.alpha) ||
    dim(node.AXOpacity)
  );
}

function elementOf(node: Record<string, unknown>, hiddenAncestor = false): A11yElement | null {
  const texts = TEXT_KEYS.flatMap((k) => (typeof node[k] === "string" && node[k].trim() ? [node[k].trim()] : []));
  const role = ROLE_KEYS.flatMap((k) => (typeof node[k] === "string" ? [node[k]] : [])).join(" ");
  let frame: Rect | null = null;
  for (const k of FRAME_KEYS) {
    if (node[k] !== undefined) {
      frame = parseRect(node[k]);
      if (frame) break;
    }
  }
  if (!frame) frame = parseRect(node);
  if (texts.length === 0 && !role) return null;
  // A hidden ancestor hides the whole subtree, whatever the children state.
  return { texts, role, frame, hidden: hiddenAncestor || hiddenNode(node) };
}

/**
 * Parse one accessibility dump: every element with its words, role, frame, and hidden flag, plus the
 * screen frame in the dump's own units (points, where the PNG is pixels). The screen is the largest
 * application or window frame, or a stated screen size. No screen, no identity: fail closed.
 */
export function parseA11y(dump: string): ParsedA11y {
  if (!dump.trim()) return { screen: null, elements: [], problems: ["the accessibility dump is empty"] };
  let root: unknown;
  try {
    root = JSON.parse(dump);
  } catch {
    return { screen: null, elements: [], problems: ["the accessibility dump is not parseable JSON"] };
  }
  const elements: A11yElement[] = [];
  let stated: Rect | null = null;
  const walk = (node: unknown, key: string, hiddenAncestor = false): void => {
    if (Array.isArray(node)) {
      node.forEach((child) => walk(child, key, hiddenAncestor));
      return;
    }
    if (!isRecord(node)) return;
    const hidden = hiddenAncestor || hiddenNode(node);
    if (/^(screen|window|display)$/i.test(key)) {
      const size = parseRect(node) ?? rectOf(0, 0, asNumber(node.width), asNumber(node.height));
      if (size && size.width > 0 && size.height > 0) stated = size;
    }
    const element = elementOf(node, hiddenAncestor);
    if (element) elements.push(element);
    for (const [childKey, child] of Object.entries(node)) {
      if (!FRAME_KEYS.includes(childKey)) walk(child, childKey, hidden);
    }
  };
  walk(root, "");
  const roots = elements.filter(
    (e) => !e.hidden && e.frame && e.frame.width > 0 && e.frame.height > 0 && /(application|window|screen)/i.test(e.role),
  );
  roots.sort((a, b) => b.frame!.width * b.frame!.height - a.frame!.width * a.frame!.height);
  const screen = stated ?? roots[0]?.frame ?? null;
  const problems: string[] = [];
  if (elements.length === 0) problems.push("the accessibility dump holds no elements");
  if (!screen) problems.push("the accessibility dump holds no parseable application, window, or screen frame");
  return { screen, elements, problems };
}

/** Fully inside the screen, within a point of rounding. Required words must clear this. */
export const insideScreen = (frame: Rect, screen: Rect): boolean =>
  frame.width > 0 &&
  frame.height > 0 &&
  frame.x >= screen.x - 1 &&
  frame.y >= screen.y - 1 &&
  frame.x + frame.width <= screen.x + screen.width + 1 &&
  frame.y + frame.height <= screen.y + screen.height + 1;

/** Any real part on the screen. Forbidden, error, and prompt words count on this, hidden ones never. */
export const visibleOnScreen = (frame: Rect, screen: Rect): boolean =>
  frame.width > 0 &&
  frame.height > 0 &&
  frame.x < screen.x + screen.width &&
  frame.y < screen.y + screen.height &&
  frame.x + frame.width > screen.x &&
  frame.y + frame.height > screen.y;

const says = (element: A11yElement, word: string): boolean =>
  element.texts.some((t) => t.toLowerCase().includes(word.toLowerCase()));

/** The visible identity of a dump: every visible word with its role and rounded frame, sorted. */
export function visibleIdentity(parsed: ParsedA11y): string {
  if (!parsed.screen) return "";
  const screen = parsed.screen;
  const head = `screen ${Math.round(screen.x)},${Math.round(screen.y)},${Math.round(screen.width)},${Math.round(screen.height)}`;
  return [head, ...parsed.elements
    .filter((e) => !e.hidden && e.frame && e.texts.length > 0 && visibleOnScreen(e.frame, screen))
    .map((e) => {
      const f = e.frame!;
      return `${e.texts.join("|")} [${e.role}] ${Math.round(f.x)},${Math.round(f.y)},${Math.round(f.width)},${Math.round(f.height)}`;
    })
    .sort()].join("\n");
}

export interface ScreenCheck {
  problems: string[];
  parsed: ParsedA11y;
  /** The elements that satisfied the required groups, for the pixel ink check. */
  matched: A11yElement[];
}

/** The problems with one capture's screen identity, and the framed elements that carried it. */
export function screenCheck(
  name: string,
  a11y: string,
  rules: ScreenRule[] = SCREEN_RULES,
  pixels?: { width: number; height: number },
): ScreenCheck {
  const parsed = parseA11y(a11y);
  const rule = rules.find((r) => r.name === name);
  if (!rule) return { problems: [`no screen identity rule for ${name}`], parsed, matched: [] };
  if (!a11y.trim()) {
    return { problems: [`${name} has no accessibility dump, so its screen cannot be identified`], parsed, matched: [] };
  }
  if (!parsed.screen) {
    return { problems: parsed.problems.map((p) => `${name}: ${p}, so its screen cannot be identified`), parsed, matched: [] };
  }
  const screen = parsed.screen;
  const problems: string[] = [];
  const matched: A11yElement[] = [];
  if (pixels) {
    const dumpShape = screen.width / screen.height;
    const pngShape = pixels.width / pixels.height;
    if (Math.abs(dumpShape - pngShape) / pngShape > 0.02) {
      problems.push(
        `${name} dump screen is ${screen.width}x${screen.height} and the PNG is ${pixels.width}x${pixels.height}: the shapes do not agree`,
      );
    }
  }
  // A required word needs a plausibly sized element of its own: at least 12 by 10 points, no
  // taller than 35 percent of the screen, no more than 35 percent of its area, and never the
  // application, window, or screen element itself. One point frames and a full screen group
  // label therefore satisfy nothing. Real text, button, card note, and legal line frames in
  // this app sit well inside those bounds; the real dump shape stays a residual.
  const plausible = (e: A11yElement): boolean =>
    !!e.frame &&
    !/(application|window|screen)/i.test(e.role) &&
    e.frame.width >= 12 &&
    e.frame.height >= 10 &&
    e.frame.height <= screen.height * 0.35 &&
    e.frame.width * e.frame.height <= screen.width * screen.height * 0.35;
  // A store price line is the store answer shape, never the words alone and never any digit
  // anywhere: the app renders the store display price directly before "a month" or "a year",
  // so a real currency marker must stand against the amount in that exact place. A three letter
  // code must be a currency code the runtime itself knows, so "ABC 9" and "9 THE" are no price
  // while CHF is; beside the symbols, the letter markers real storefronts print are named,
  // Rp, RM, Rs, S/. and S/, Mex$, E£, SR, kr and kr. and the ruble marker with its dot, the
  // Arabic dirham, riyal, dinar and pound markers, and the Czech, Polish, Hungarian, Romanian
  // and other markers, on either side of the amount, because locales put them on either side.
  // The amount is a grouped, Indian lakh grouped, or plain digit amount, decimal digits in any numbering system the runtime knows read as theirs, with at most two
  // decimal digits, and never zero: a free or zero line is no store plan. The balance, plainly:
  // a few real three letter codes are also plain English words (ALL, TRY, TOP, PEN, CUP, MAD and
  // their kin), and a bare R is a letter before it is a rand, so those markers count only against
  // an amount carrying a grouping or decimal separator, the shape a storefront prints them in,
  // and "9 PEN", "TRY 9", "R 9", and "9 R" are no price while a decimal amount against the same
  // marker is. "24 hours before a month ends" and "3 features refreshed a month" hold no such
  // shape. The limits, plainly: this is a shape check only, not store proof, no price, currency,
  // or amount is typed or expected, a decimal amount against a word code can still be prose, a
  // sidecar inventing the shape is the no OCR residual below, and a display price in a digit block
  // the runtime does not know, an unlisted local abbreviation, a word code against a bare integer, or a compact
  // form would false fail in the safe direction. The other side of the balance, named exactly:
  // a bare integer against a code or local marker that is not a plain English word reads as a
  // price, 9 RON, CAD 9, 9 din, SR 9, 9 Br, 9 Ft, 9 kn, and 9 lek included, because several of
  // those storefronts print bare integers in fact; a code tight against the amount reads too;
  // and a three digit group after a separator reads as grouping, so a three decimal spelling
  // cannot be told from a grouped amount by shape. The named dollar prefixes read, COL$, RD$,
  // TT$, and Bds$ included; an unlisted one still false fails in the safe direction. A minus
  // sign standing before the amount, any Unicode dash or minus, a fullwidth, small, or
  // nonbreaking minus and an em dash included, tight or separated by space, is no store plan,
  // a dash separator before a real amount false failing with it in the safe direction, and the
  // Choose control and the period are paired, monthly with a month and yearly with a year. The
  // simulator locale stays a residual, and the store failure path needs no price at all.
  const codes = (() => {
    try {
      return Intl.supportedValuesOf("currency").join("|");
    } catch {
      return "USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|SEK|NOK|DKK|PLN|CZK|HUF|RON|BRL|MXN|ZAR|INR|IDR|MYR|PHP|THB|VND|KRW|TWD|HKD|SGD|CNY|TRY|ILS|AED|SAR|QAR|KWD|EGP|NGN|KES|CLP|COP|PEN|ARS|UAH|RUB|HRK|BGN|RSD|ISK";
    }
  })();
  const amount = String.raw`(?:\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d{1,2})?|\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
  const glyph = String.raw`[$\u20ac\u00a3\u00a5\u20b9\u20bd\u20a9\u20aa\u20ab\u0e3f\u20b1\u00a2\u20ba\u20b4\u20b8\u20bc\u20be\u20ad\u20ae\u09f3\u17db\u20a6\u20b5\u20a1\u20b2\u20a8]`;
  const letters =
    "Mex\\$|E£|SR|Rp|RM|Rs\\.?|S/\\.|S/|kr\\.?|Kč|zł|Ft|lei|din|kn|KSh|TSh|Br|lekë|lek|R|лв|ден|руб\\.?|د\\.إ\\.?|ر\\.س\\.?|ر\\.ق\\.?|د\\.ك\\.?|ج\\.م\\.?";
  const marker = `(?:(?:COL|Bds|RD|TT|EC|FJ|GY|BZ|SR|CI|KY|BS|BM|BN|J|N|L|E|Z|G)\\$|(?:US|HK|NT|NZ|AU|CA|MX|JP|CN|GH|A|C|R|S|T)?${glyph}|${codes}|${letters})`;
  // Real codes that are also plain English words, and the bare rand letter. Against a bare
  // integer they read as prose; against a grouped or decimal amount they read as a price.
  const wordMarkers = new Set(["ALL", "BAM", "BOB", "COP", "CUP", "DOP", "GEL", "LAK", "MAD", "MOP", "NAD", "PEN", "RUB", "SOS", "TOP", "TRY", "R"]);
  const priceShape = (raw: string, word: string): boolean => {
    // Fullwidth and small currency glyphs are the glyphs they are.
    const text = plainDigits(raw).replace(/[\uff04\ufe69]/g, "$").replace(/\uffe1/g, "\u00a3").replace(/\uffe5/g, "\u00a5").replace(/\uffe6/g, "\u20a9").replace(/\uffe0/g, "\u00a2");
    // No i flag: a currency code is uppercase, so "9 abc a month" is no price.
    const shape = new RegExp(
      `(?:^|\\s)(?:(${marker})\\s?(${amount})|(${amount})\\s?(${marker}))\\s+${word.replace(/^a /, "[Aa]\\s+")}\\b`,
      "g",
    );
    for (const m of text.matchAll(shape)) {
      // A minus before the amount, any Unicode dash, the true, fullwidth, small, and
      // nonbreaking minus and the en and em dash included, beside a soft hyphen, heavy
      // minus, and hyphen bullet, tight or separated by space, is a negative line, never a
      // store plan. The match may hold the space after it.
      if (/[\p{Dash}\u00ad\u2043\u2796]\s*$/u.test(text.slice(0, m.index))) continue;
      const mark = m[1] ?? m[4];
      const sum = m[2] ?? m[3];
      if (!/[1-9]/.test(sum)) continue; // zero, in any spelling, is no store plan
      if (wordMarkers.has(mark) && !/[.,\u00a0\u202f ]\d/.test(sum)) continue;
      return true;
    }
    return false;
  };
  const saysRequired = (e: A11yElement, word: string): boolean =>
    word === "a month" || word === "a year" ? e.texts.some((t) => priceShape(t, word)) : says(e, word);
  const candidates = (group: string[]): A11yElement[] =>
    parsed.elements.filter(
      (e) =>
        !e.hidden &&
        e.frame &&
        insideScreen(e.frame, screen) &&
        plausible(e) &&
        group.some((word) => saysRequired(e, word)),
    );
  // Distinct elements, frames, and words for distinct groups, by backtracking. One conglomerate
  // label can never satisfy a screen, copies of it at the same or different frames cannot
  // either, because an element that also matches another required group is no candidate at
  // all, no frame or normalized text may be reused, and no two picked frames may overlap by
  // more than a quarter of the smaller one, so distinct words on frames offset by a point and
  // otherwise on top of each other are one place on the screen, not a screen. A slight touch
  // between neighboring text frames stays allowed. A greedy first pick can never refuse a
  // screen whose words do sit on distinct elements.
  const assign = (groups: string[][]): A11yElement[] | null => {
    const lists = groups.map((group, i) =>
      candidates(group).filter((e) =>
        groups.every((other, j) => j === i || !other.some((word) => saysRequired(e, word))),
      ),
    );
    const used = new Set<A11yElement>();
    const frames = new Set<string>();
    const texts = new Set<string>();
    const picked: A11yElement[] = [];
    const frameKey = (e: A11yElement) => `${e.frame!.x},${e.frame!.y},${e.frame!.width},${e.frame!.height}`;
    const textKey = (e: A11yElement) => e.texts.join("|").trim().toLowerCase();
    const stacked = (a: Rect, b: Rect): boolean => {
      const wide = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const tall = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      return wide > 0 && tall > 0 && wide * tall > 0.25 * Math.min(a.width * a.height, b.width * b.height);
    };
    const go = (i: number): boolean => {
      if (i === lists.length) return true;
      for (const e of lists[i]) {
        if (used.has(e) || frames.has(frameKey(e)) || texts.has(textKey(e))) continue;
        if (picked.some((other) => stacked(e.frame!, other.frame!))) continue;
        used.add(e);
        frames.add(frameKey(e));
        texts.add(textKey(e));
        picked.push(e);
        if (go(i + 1)) return true;
        picked.pop();
        used.delete(e);
        frames.delete(frameKey(e));
        texts.delete(textKey(e));
      }
      return false;
    };
    return go(0) ? [...picked] : null;
  };
  let mustHeld = true;
  for (const group of rule.mustShow) {
    if (candidates(group).length === 0) {
      mustHeld = false;
      problems.push(
        `${name} is not the named screen: none of "${group.join(" | ")}" is visible with a plausibly sized frame inside the screen`,
      );
    }
  }
  if (mustHeld && !rule.oneOf) {
    const found = assign(rule.mustShow);
    if (found) matched.push(...found);
    else {
      problems.push(
        `${name} required words do not sit on distinct elements: one conglomerate label is not a screen`,
      );
    }
  }
  if (rule.oneOf) {
    let held: A11yElement[] | null = null;
    if (mustHeld) {
      for (const alternative of rule.oneOf) {
        held = assign([...rule.mustShow, ...alternative.groups]);
        if (held) break;
      }
    }
    if (held) matched.push(...held);
    else if (mustHeld) {
      problems.push(
        `${name} shows neither ${rule.oneOf.map((a) => a.label).join(" nor ")} on distinct plausibly sized elements with frames inside the screen: a spinner, a missing plan note on its own, a title with Restore, or one conglomerate label is not a settled paywall`,
      );
    }
  }
  const visibleWord = (word: string): boolean =>
    parsed.elements.some((e) => !e.hidden && e.frame && visibleOnScreen(e.frame, screen) && says(e, word));
  // A non hidden prompt, error, or alert fails closed whatever its frame: frameless, zero size,
  // and offscreen prove nothing about the picture, and none of them is app copy a capture may
  // carry. A hidden one does not trip, and wrong screen words stay visible only, so a screen
  // underneath cannot refuse a real capture.
  const presentWord = (word: string): boolean => parsed.elements.some((e) => !e.hidden && says(e, word));
  for (const word of rule.mustNotShow) {
    if (visibleWord(word)) problems.push(`${name} shows "${word}" on the screen, so it is another screen`);
  }
  for (const word of ERROR_MARKERS) {
    if (presentWord(word)) problems.push(`${name} shows an app error: "${word}"`);
  }
  for (const word of PROMPT_MARKERS) {
    if (presentWord(word)) problems.push(`${name} shows a system prompt or overlay: "${word}"`);
  }
  const alert = parsed.elements.find(
    (e) => !e.hidden && /(alert|dialog)/i.test(e.role),
  );
  if (alert) problems.push(`${name} shows an alert or dialog over the screen`);
  return { problems, parsed, matched };
}

/** The problems with one capture's screen identity. An empty list means the named screen is there. */
export function screenProblems(
  name: string,
  a11y: string,
  rules: ScreenRule[] = SCREEN_RULES,
  pixels?: { width: number; height: number },
): string[] {
  return screenCheck(name, a11y, rules, pixels).problems;
}

/**
 * Ink in one required frame: the share of its PNG pixels standing clear of the frame's own most
 * common color. Real words and controls carry ink; a blank stretch of ground carries none.
 */
export function frameInkShare(image: Image, screen: Rect, frame: Rect): number {
  const x0 = Math.max(0, Math.floor(((frame.x - screen.x) / screen.width) * image.width));
  const y0 = Math.max(0, Math.floor(((frame.y - screen.y) / screen.height) * image.height));
  const x1 = Math.min(image.width, Math.ceil(((frame.x + frame.width - screen.x) / screen.width) * image.width));
  const y1 = Math.min(image.height, Math.ceil(((frame.y + frame.height - screen.y) / screen.height) * image.height));
  if (x1 <= x0 || y1 <= y0) return 0;
  const counts = new Map<string, number>();
  const pixel = (x: number, y: number): number[] => {
    const i = (y * image.width + x) * image.channels;
    return image.channels >= 3 ? [image.data[i], image.data[i + 1], image.data[i + 2]] : [image.data[i]];
  };
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const key = pixel(x, y).join(",");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  let ground = "";
  let most = 0;
  for (const [key, n] of counts) {
    if (n > most) {
      most = n;
      ground = key;
    }
  }
  const groundColor = ground.split(",").map(Number);
  let ink = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const color = pixel(x, y);
      if (Math.max(...color.map((v, k) => Math.abs(v - groundColor[k]))) > 32) ink += 1;
    }
  }
  return ink / ((x1 - x0) * (y1 - y0));
}

export function gateScreens(frames: Frame[], opts: GateOptions): string[] {
  const minWidth = opts.minWidth ?? 750;
  const minHeight = opts.minHeight ?? 1334;
  const minBytes = opts.minBytes ?? 20_000;
  const rules = opts.rules ?? SCREEN_RULES;
  const problems: string[] = [];
  const seen = new Map<string, number>();
  const statedGap = parseMinGap(opts.minGap);
  if (statedGap === null) problems.push(`the minimum gap ${String(opts.minGap)} is not a plain share above zero and no more than 0.5`);
  const minGap = statedGap ?? 0.01;

  if (frames.length === 0) problems.push("no captures were found");
  for (const name of opts.required) {
    const count = frames.filter((f) => f.shot.name === name).length;
    if (count !== 1) problems.push(`capture ${name} appears ${count} times, exactly once is required`);
    if (!rules.some((r) => r.name === name)) problems.push(`no screen identity rule for ${name}`);
  }

  const hashes = new Map<string, string>();
  frames.forEach((frame, index) => {
    const { shot, a11y, a11yAfter, image } = frame;
    seen.set(shot.name, (seen.get(shot.name) ?? 0) + 1);
    if (shot.width < minWidth || shot.height < minHeight) {
      problems.push(`${shot.name} is ${shot.width}x${shot.height}, below the ${minWidth}x${minHeight} iPhone floor`);
    }
    if (shot.height <= shot.width) problems.push(`${shot.name} is not portrait`);
    if (shot.bytes < minBytes) problems.push(`${shot.name} is only ${shot.bytes} bytes`);
    if (!image) {
      problems.push(`${shot.name} carries no decoded pixels, so its picture cannot be bound to its words`);
    } else {
      if (image.width !== shot.width || image.height !== shot.height) {
        problems.push(`${shot.name} pixels are ${image.width}x${image.height} and its record says ${shot.width}x${shot.height}`);
      }
      const stats = colourStats(image);
      if (stats.topShare > 0.97 || stats.distinct < 8) {
        problems.push(
          `${shot.name} looks blank: one color covers ${(stats.topShare * 100).toFixed(1)}% of the screen, ${stats.distinct} colors`,
        );
      }
      if (stats.flatShare < 0.5) {
        problems.push(
          `${shot.name} holds no flat screen ground: only ${(stats.flatShare * 100).toFixed(1)}% of nearby pixel pairs agree, which is color noise or a gradient, not a screen`,
        );
      }
    }
    const before = hashes.get(shot.sha256);
    if (before) problems.push(`${shot.name} is byte identical to ${before}`);
    hashes.set(shot.sha256, shot.name);

    const check = screenCheck(shot.name, a11y, rules, { width: shot.width, height: shot.height });
    problems.push(...check.problems);
    if (image && check.parsed.screen) {
      const screen = check.parsed.screen;
      for (const element of new Set(check.matched)) {
        if (element.frame && frameInkShare(image, screen, element.frame) < 0.004) {
          problems.push(
            `${shot.name} words "${element.texts[0] ?? ""}" carry a frame inside the screen and no ink in the PNG inside that frame`,
          );
        }
      }
    }
    if (a11yAfter === undefined || !a11yAfter.trim()) {
      problems.push(`${shot.name} has no accessibility dump from after the PNG, so the picture cannot be bound to one settled screen`);
    } else {
      const after = parseA11y(a11yAfter);
      if (!after.screen) {
        problems.push(...after.problems.map((p) => `${shot.name} after the PNG: ${p}`));
      } else {
        const dumpShape = after.screen.width / after.screen.height;
        const pngShape = shot.width / shot.height;
        if (Math.abs(dumpShape - pngShape) / pngShape > 0.02) {
          problems.push(
            `${shot.name} after dump screen is ${after.screen.width}x${after.screen.height} and the PNG is ${shot.width}x${shot.height}: the shapes do not agree`,
          );
        }
        if (check.parsed.screen && visibleIdentity(after) !== visibleIdentity(check.parsed)) {
          problems.push(`${shot.name} changed visible identity between the dumps around the PNG, so the picture is not one settled screen`);
        }
      }
    }

    if (index > 0) {
      const previous = frames[index - 1];
      if (previous.shot.width !== shot.width || previous.shot.height !== shot.height) {
        problems.push(`${shot.name} is a different size from ${previous.shot.name}`);
      } else if (!image || !previous.image) {
        problems.push(`${shot.name} has no pixels to compare with ${previous.shot.name}`);
      } else {
        let gap: number | null = null;
        try {
          gap = difference(previous.image, image);
        } catch (err) {
          problems.push(`${shot.name} cannot be compared with ${previous.shot.name}: ${err instanceof Error ? err.message : String(err)}`);
        }
        if (gap !== null && gap < minGap) {
          problems.push(
            shot.name.endsWith("-scrolled") || shot.name.endsWith("-plan")
              ? `${shot.name} differs from the capture before it by only ${(gap * 100).toFixed(2)}%: the screen did not move`
              : `${shot.name} differs from ${previous.shot.name} by only ${(gap * 100).toFixed(2)}%: the screen did not change`,
          );
        }
      }
    }
  });

  for (const [name, count] of seen) if (count > 1) problems.push(`capture ${name} appears ${count} times`);
  return problems;
}

export function runGate(argv: string[]): number {
  const flag = (name: string, fallback?: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : fallback;
  };
  // Machinery seams for the capture script's bounded polling, same parser, no app hook: check one
  // dump against one named rule, state the dump's screen size in points, or print its visible identity.
  const checkName = flag("check-a11y");
  if (checkName !== undefined) {
    const path = argv[argv.indexOf("--check-a11y") + 2];
    if (!path || !existsSync(path)) {
      console.error(`FAIL CLOSED: no accessibility dump at ${path ?? ""}`);
      return 1;
    }
    const problems = screenProblems(checkName, readFileSync(path, "utf8"));
    problems.forEach((p) => console.log(p));
    return problems.length ? 1 : 0;
  }
  for (const mode of ["screen-size", "identity"] as const) {
    const path = flag(mode);
    if (path !== undefined) {
      if (!existsSync(path)) {
        console.error(`FAIL CLOSED: no accessibility dump at ${path}`);
        return 1;
      }
      const parsed = parseA11y(readFileSync(path, "utf8"));
      if (!parsed.screen) {
        parsed.problems.forEach((p) => console.error(`FAIL CLOSED: ${p}`));
        return 1;
      }
      console.log(mode === "screen-size" ? `${parsed.screen.width} ${parsed.screen.height}` : visibleIdentity(parsed));
      return 0;
    }
  }
  const dir = flag("dir");
  if (!dir) {
    console.error("usage: screenshot-gate.ts --dir <folder> [--require a,b,c] [--min-gap 0.01] [--report file]");
    return 2;
  }
  const required = (flag("require") ?? REQUIRED_CAPTURES.join(","))
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const report = flag("report") ?? join(dir, "manifest.json");
  const problems: string[] = [];
  const statedGap = parseMinGap(flag("min-gap"));
  if (statedGap === null) {
    problems.push(`the minimum gap ${flag("min-gap")} is not a plain share above zero and no more than 0.5`);
  }
  const minGap = statedGap ?? 0.01;

  const names = readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith(".png"))
    .sort();
  const frames: Frame[] = [];
  let prev: Image | null = null;
  let prevName = "";
  for (const name of names) {
    const path = join(dir, name);
    const bytes = readFileSync(path);
    let img: Image;
    try {
      img = decodePng(bytes);
    } catch (err) {
      problems.push(`${name} cannot be read: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    const base = name.replace(/\.png$/i, "");
    const a11yPath = join(dir, `${base}.a11y.txt`);
    const afterPath = join(dir, `${base}.a11y-after.txt`);
    const a11y = existsSync(a11yPath) ? readFileSync(a11yPath, "utf8") : "";
    const a11yAfter = existsSync(afterPath) ? readFileSync(afterPath, "utf8") : "";
    const stats = colourStats(img);
    const shot: Shot = {
      name: base,
      width: img.width,
      height: img.height,
      bytes: statSync(path).size,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      distinct: stats.distinct,
      topShare: Number(stats.topShare.toFixed(4)),
      flatShare: Number(stats.flatShare.toFixed(4)),
    };
    let diff: number | null = null;
    if (prev) {
      try {
        diff = Number(difference(prev, img).toFixed(4));
      } catch (err) {
        // A mixed size or mixed format set is a clean gate failure below, with a manifest, never a crash.
        problems.push(`${base} cannot be compared with ${prevName}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    frames.push({ shot, a11y, a11yAfter, image: img, diffFromPrev: diff });
    prev = img;
    prevName = base;
  }
  problems.push(...gateScreens(frames, { required, minGap }));

  const manifest = {
    captures: frames.map((f) => ({
      ...f.shot,
      diffFromPrev: f.diffFromPrev,
      accessibilityBytes: f.a11y.length,
      accessibilityAfterBytes: f.a11yAfter?.length ?? 0,
    })),
    problems,
  };
  writeFileSync(report, `${JSON.stringify(manifest, null, 2)}\n`);

  for (const f of frames) {
    const gap = f.diffFromPrev === null ? "" : `, ${(f.diffFromPrev * 100).toFixed(2)}% from the capture before`;
    console.log(
      `${f.shot.name}: ${f.shot.width}x${f.shot.height}, ${f.shot.bytes} bytes, ${f.shot.distinct} colors, top ${(f.shot.topShare * 100).toFixed(1)}%, flat ${(f.shot.flatShare * 100).toFixed(1)}%${gap}, a11y ${f.a11y.length} plus ${f.a11yAfter?.length ?? 0} bytes, sha256 ${f.shot.sha256.slice(0, 16)}`,
    );
  }
  if (problems.length) {
    console.log("SCREENSHOT GATE: FAIL");
    for (const p of problems) console.log(`  ${p}`);
    return 1;
  }
  console.log(`SCREENSHOT GATE: PASS. ${frames.length} identified captures, manifest at ${report}`);
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith("screenshot-gate.ts")) {
  process.exit(runGate(process.argv.slice(2)));
}
