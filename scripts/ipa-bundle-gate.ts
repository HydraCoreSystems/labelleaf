// Asserts that a finished iOS app holds exactly one nonempty embedded JavaScript bundle.
//
// Usage:
//   npx tsx scripts/ipa-bundle-gate.ts path/to/App.ipa [--report bundle-check.txt]
//   npx tsx scripts/ipa-bundle-gate.ts path/to/App.app [--report bundle-check.txt]
//
// A Release build with an empty or missing bundle launches to a blank screen, and two bundles mean the
// wrong one can be picked up. So: exactly one bundle whose name ends in .jsbundle, in any letter case,
// anywhere in the archive, it must be main.jsbundle at the app root, and it must be at or above a
// size floor (exactly 100,000 bytes clears the size rule; the rule is at or above, never above only).
// A loose bundle beside the app in Payload counts, and so does a bundle outside Payload altogether,
// because either would ship too. A directory whose name ends in .jsbundle counts as a bundle
// directory at zero bytes, empty or holding files, in an IPA and in a built folder alike, so
// exactly one bundle is never read as exactly one bundle file plus a bundle named folder.
//
// The app itself is bound, never assumed. An IPA must hold exactly one app anywhere, in any
// letter case (.APP counts as an app; a nested .appex does not),
// Payload/LabelLeaf.app, with a nonempty Info.plist, a nonempty LabelLeaf executable, and the bundle
// all inside that same app, so identity can never come from one app and a bundle from another. A
// built app folder must itself be named LabelLeaf.app and hold the same three at its root, with no
// nested app. The CLI states which shape it was handed, so a root only bundle in an IPA can never
// pass as an app folder.
//
// The size rule is SIZE ONLY, labeled that way everywhere it is reported. There is no content check
// at or above the floor: 100,000 bytes of anything named main.jsbundle clears the size rule. No Hermes
// magic bytes and no plain JavaScript shape are asserted here, because neither can be stated safely
// without a real bundle from this app to read them from, and inventing a magic value would be worse
// than naming the gap. Real bundle content stays a named residual until a real bundle exists. The
// bytes are scanned once for the store hook literal, but that scan is not proof for Hermes bytecode:
// a minified identifier need not survive as that string, and the literal is never read as proof of
// anything about Hermes bytecode.
//
// IPA reading depends on unzip listing text, so that text is parsed strictly and cross checked
// between the name list and the sized listing. A malformed, truncated, or ambiguous listing fails
// closed instead of yielding a guessed entry list. Exit 0 only when every rule holds.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";

export interface BundleEntry {
  /** Path inside the app bundle, such as `main.jsbundle`. */
  name: string;
  size: number;
}

export interface BundleGateResult {
  bundles: BundleEntry[];
  problems: string[];
}

/**
 * A real LabelLeaf bundle is expected to be well over a megabyte. This floor only catches an empty or
 * stub file. It is a size only rule: clearing it says nothing about what the bytes are.
 */
export const MIN_BUNDLE_BYTES = 100_000;

/** Store or data hooks that must never reach a release bundle. */
export const FORBIDDEN_MARKERS = ["injectStoreLibrary"];

/** The one app this gate accepts, in an IPA and as a built folder. */
export const EXPECTED_APP = "LabelLeaf.app";
export const EXPECTED_EXECUTABLE = "LabelLeaf";

/**
 * Strip the exact `Payload/LabelLeaf.app/` prefix only, so a checker sees the same paths for an IPA
 * and a built .app folder. Any other app keeps its whole name, so a bundle in another app can never
 * read as the app root bundle, and a loose bundle beside or outside Payload stays visible too.
 */
export function appRelative(name: string): string {
  const prefix = `Payload/${EXPECTED_APP}/`;
  return name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

export interface BundleJudgeOptions {
  /** Which shape the CLI was handed. Inferred from a Payload path only when a caller does not say. */
  kind?: "ipa" | "app";
  /** The built folder name, required to be LabelLeaf.app in app shape when the CLI states it. */
  appName?: string;
}

export function judgeBundles(
  entries: BundleEntry[],
  minBytes = MIN_BUNDLE_BYTES,
  opts: BundleJudgeOptions = {},
): BundleGateResult {
  const problems: string[] = [];
  const kind = opts.kind ?? (entries.some((e) => e.name.startsWith("Payload/")) ? "ipa" : "app");
  // Any letter case counts, so a stale.JSBUNDLE cannot hide beside the real bundle. The one bundle
  // still has to be spelled main.jsbundle exactly, below. A directory component ending in
  // .jsbundle is a bundle directory at zero bytes, counted once however many entries it holds and
  // beside a file of the same name too: an empty x.jsbundle folder ends in a slash, and reading
  // only the last component let it ship unseen. A bundle nested inside it counts in its own right.
  const bundles: BundleEntry[] = [];
  const bundleDirs = new Set<string>();
  for (const e of entries) {
    const name = kind === "ipa" ? appRelative(e.name) : e.name;
    const parts = name.split("/");
    parts.forEach((part, i) => {
      if (!part.toLowerCase().endsWith(".jsbundle")) return;
      if (i < parts.length - 1) {
        const dir = parts.slice(0, i + 1).join("/");
        if (!bundleDirs.has(dir)) {
          bundleDirs.add(dir);
          bundles.push({ name: dir, size: 0 });
        }
      } else bundles.push({ name, size: e.size });
    });
  }

  if (bundles.length !== 1) {
    problems.push(`expected exactly one embedded JavaScript bundle, found ${bundles.length}`);
    for (const b of bundles) problems.push(`  bundle: ${b.name} (${b.size} bytes)`);
  }
  const main = bundles.find((b) => b.name === "main.jsbundle");
  if (bundles.length === 1 && !main) {
    problems.push(`the only bundle is ${bundles[0].name}, not the app's main.jsbundle`);
  }
  if (main && main.size < minBytes) {
    problems.push(
      `main.jsbundle is ${main.size} bytes, below the ${minBytes} byte floor (the rule is at or above the floor, and it is a size only rule; content is not checked)`,
    );
  }

  // The one named app, with plist, executable and bundle in that same app. Duplicate entry names
  // are ambiguous in either shape and fail here too, not only in the unzip parser.
  if (new Set(entries.map((e) => e.name)).size !== entries.length) {
    problems.push("the entry list holds a duplicate name, so the app is ambiguous");
  }
  const appPaths = new Set<string>();
  for (const e of entries) {
    const parts = e.name.split("/");
    parts.forEach((part, i) => {
      // Any letter case counts as an app, so Payload/Other.APP can never ride beside
      // the one LabelLeaf.app. The one accepted app is still spelled exactly, below.
      // A nested .appex is not an .app and stays allowed by this rule. Only a directory
      // component is an app bundle: a resource file whose name ends in .app, the last
      // component with nothing after it, is not a second app, while an .app directory
      // or one holding anything counts.
      if (i < parts.length - 1 && part.toLowerCase().endsWith(".app")) appPaths.add(parts.slice(0, i + 1).join("/"));
    });
  }
  const root = kind === "ipa" ? `Payload/${EXPECTED_APP}/` : "";
  if (kind === "ipa") {
    if (appPaths.size !== 1 || !appPaths.has(`Payload/${EXPECTED_APP}`)) {
      problems.push(
        `expected exactly one app, Payload/${EXPECTED_APP}, found ${[...appPaths].sort().join(", ") || "none"}`,
      );
    }
  } else {
    if (opts.appName !== undefined && opts.appName !== EXPECTED_APP) {
      problems.push(`the built app folder is ${opts.appName}, not ${EXPECTED_APP}`);
    }
    if (appPaths.size > 0) {
      problems.push(`the built app holds a nested app: ${[...appPaths].sort().join(", ")}`);
    }
  }
  for (const required of ["Info.plist", EXPECTED_EXECUTABLE]) {
    const found = entries.find((e) => e.name === `${root}${required}`);
    if (!found || found.size <= 0) {
      problems.push(`${root}${required} is missing or empty, so the bundle is not bound to the LabelLeaf app`);
    }
  }
  return { bundles, problems };
}

/** Markers found in the bundle bytes. An empty list means the bundle carries none of them. */
export function findForbidden(bytes: Buffer, words: string[] = FORBIDDEN_MARKERS): string[] {
  const text = bytes.toString("latin1");
  return words.filter((w) => text.includes(w));
}

/**
 * Parses the two unzip texts an IPA read depends on, strictly, and throws on any doubt.
 *
 * `namesText` is `unzip -Z1`, one name per line. `listingText` is `unzip -l`, whose shape is an
 * Archive line, a Length Date Time Name header, a dashed separator, one sized line per entry, a
 * second separator, and a total line carrying the byte sum and the entry count. Every part is
 * required and cross checked: no carriage returns or blank lines, a closing newline on both texts,
 * a plain date and time on every entry, no duplicate name on either side, the sized names exactly
 * the name list in the same order, and the total line agreeing with both the entry count and the
 * byte sum. A malformed line, a truncated listing, or an ambiguous one such as a duplicate name or
 * a name the two texts disagree on therefore fails closed, instead of the old read that skipped
 * lines it could not match and guessed a size of zero for a name it could not find.
 */
export function parseUnzipListing(namesText: string, listingText: string): BundleEntry[] {
  const fail = (why: string): never => {
    throw new Error(`unzip listing refused: ${why}`);
  };
  const linesOf = (label: string, text: string): string[] => {
    if (!text.endsWith("\n")) fail(`the ${label} does not end in a newline, so it may be truncated`);
    if (/[\r\u0000]/.test(text)) fail(`the ${label} carries a carriage return or a null byte`);
    const lines = text.split("\n").slice(0, -1);
    if (lines.length === 0 || lines.some((line) => line.length === 0)) fail(`the ${label} is empty or holds a blank line`);
    return lines;
  };

  const names = linesOf("name list", namesText);
  for (const name of names) {
    if (name !== name.trim()) fail(`the name ${JSON.stringify(name)} carries surrounding space, so the listing is ambiguous`);
  }
  if (new Set(names).size !== names.length) fail("the name list holds a duplicate name, so the listing is ambiguous");

  const lines = linesOf("sized listing", listingText);
  if (lines.length < 6) fail("the sized listing is truncated: it cannot hold a header, an entry, and a total");
  if (!/^Archive:\s+\S.*$/.test(lines[0])) fail("the sized listing does not open with an Archive line");
  if (!/^\s*Length\s+Date\s+Time\s+Name\s*$/.test(lines[1])) fail("the sized listing header is not Length Date Time Name");
  const separator = /^\s*-+(\s+-+)*\s*$/;
  if (!separator.test(lines[2])) fail("the sized listing holds no separator under its header");
  if (!separator.test(lines[lines.length - 2])) fail("the sized listing is truncated: no separator above its total");
  const total = /^\s*(\d+)\s+(\d+) files?\s*$/.exec(lines[lines.length - 1]);
  if (!total) return fail("the sized listing is truncated or malformed: its last line is not a byte and file total");

  const entries: BundleEntry[] = [];
  for (const line of lines.slice(3, -2)) {
    const m = /^\s*(\d+)\s+(\S+)\s+(\S+)\s+(\S.*)$/.exec(line);
    if (!m) return fail(`the sized listing line ${JSON.stringify(line)} is malformed`);
    if (!/^\d{2,4}[-/]\d{2}[-/]\d{2,4}$/.test(m[2]) || !/^\d{2}:\d{2}(:\d{2})?$/.test(m[3])) {
      fail(`the sized listing line ${JSON.stringify(line)} carries no plain date and time`);
    }
    if (m[4] !== m[4].trim()) fail(`the name ${JSON.stringify(m[4])} carries surrounding space, so the listing is ambiguous`);
    const size = Number(m[1]);
    if (!Number.isSafeInteger(size)) fail(`the sized listing line ${JSON.stringify(line)} carries no plain size`);
    entries.push({ name: m[4], size });
  }
  if (entries.length === 0) fail("the sized listing holds no entries");
  if (new Set(entries.map((e) => e.name)).size !== entries.length) {
    fail("the sized listing holds a duplicate name, so the listing is ambiguous");
  }
  if (entries.length !== names.length || entries.some((e, i) => e.name !== names[i])) {
    fail("the name list and the sized listing disagree, so the listing is ambiguous");
  }
  if (Number(total[2]) !== entries.length) fail("the total file count does not match the entries listed");
  if (Number(total[1]) !== entries.reduce((sum, e) => sum + e.size, 0)) {
    fail("the total byte count does not match the entry sizes listed");
  }
  return entries;
}

function unzipEntries(file: string): BundleEntry[] {
  // A real IPA holds thousands of entries, directory entries included, so the listings get the
  // same generous buffer as the bundle readback instead of the small default.
  return parseUnzipListing(
    execFileSync("unzip", ["-Z1", file], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }),
    execFileSync("unzip", ["-l", file], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }),
  );
}

function walk(dir: string, base = dir, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    // Directories are entries too, spelled with their trailing slash as an archive spells
    // them, so an empty nested Other.app folder counts in a built app exactly as the same
    // empty directory entry counts in an IPA. A walk of files only let it pass unseen.
    if (statSync(full).isDirectory()) {
      out.push(`${relative(base, full)}/`);
      walk(full, base, out);
    } else out.push(relative(base, full));
  }
  return out;
}

function main(argv: string[]): number {
  const args = argv.filter((a) => !a.startsWith("--"));
  const reportAt = argv.indexOf("--report");
  const report = reportAt >= 0 ? argv[reportAt + 1] : undefined;
  const target = args[0];
  if (!target) {
    console.error("usage: ipa-bundle-gate.ts <ipa or .app> [--report file]");
    return 2;
  }

  const lines: string[] = [];
  const say = (s = "") => {
    console.log(s);
    lines.push(s);
  };
  const problems: string[] = [];
  let entries: BundleEntry[];
  let bytes: Buffer | null = null;
  let isDirectory = false;

  try {
    isDirectory = statSync(target).isDirectory();
    if (isDirectory) {
      entries = walk(target).map((name) => ({ name, size: statSync(join(target, name)).size }));
      say(`app: ${target}`);
    } else {
      entries = unzipEntries(target);
      say(`ipa: ${target}`);
    }
  } catch (err) {
    console.error(`FAIL: cannot read ${target}: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }

  // The CLI states the shape, so an IPA holding only a root bundle never reads as an app folder.
  const result = judgeBundles(entries, MIN_BUNDLE_BYTES, {
    kind: isDirectory ? "app" : "ipa",
    appName: isDirectory ? basename(target.replace(/\/+$/, "")) : undefined,
  });
  problems.push(...result.problems);
  say(`embedded JavaScript bundles: ${result.bundles.length}`);
  for (const b of result.bundles) say(`  ${b.name} (${b.size} bytes)`);

  if (result.bundles.length === 1) {
    const only = result.bundles[0].name;
    try {
      bytes = isDirectory
        ? readFileSync(join(target, only))
        : execFileSync("unzip", ["-p", target, `Payload/${EXPECTED_APP}/${only}`], {
            maxBuffer: 64 * 1024 * 1024,
          });
    } catch (err) {
      problems.push(`could not read ${only}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (bytes) {
    if (bytes.length !== result.bundles[0].size) {
      problems.push(
        `the bundle read back at ${bytes.length} bytes, not the ${result.bundles[0].size} bytes the listing named`,
      );
    }
    const found = findForbidden(bytes);
    if (found.length) problems.push(`store hook literal in the bundle: ${found.join(", ")}`);
    else say("store hook literal: absent (a literal scan only; not proof that no hook shipped in Hermes bytecode)");
  }
  say(
    "bundle content: NOT CHECKED. The floor is a size only rule, so 100000 bytes of anything named main.jsbundle would clear it, exactly at the floor included. No Hermes magic or plain JavaScript shape is asserted without a real bundle to read one from. Real bundle content is a named residual.",
  );

  say();
  if (problems.length) {
    say("BUNDLE CHECK: FAIL");
    for (const p of problems) say(`  ${p}`);
  } else {
    say("BUNDLE CHECK: PASS. Exactly one main.jsbundle at or above the size only floor, inside the one LabelLeaf app. Its content is unproved.");
  }
  if (report) writeFileSync(report, `${lines.join("\n")}\n`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] && process.argv[1].endsWith("ipa-bundle-gate.ts")) {
  process.exit(main(process.argv.slice(2)));
}
