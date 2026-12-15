// Sets manual signing on the app target configurations only, and nowhere else.
//
// Usage, after Expo prebuild and before xcodebuild archive:
//   npx tsx scripts/ios-signing-scope.ts \
//     --project ios/LabelLeaf.xcodeproj/project.pbxproj \
//     --bundle-id com.gatheringmoss.labelleaf \
//     --profile "LabelLeaf App Store" \
//     --team ABCDE12345 \
//     [--report signing-scope.txt]
//
// Why: the global xcodebuild command line used to carry PROVISIONING_PROFILE_SPECIFIER and
// CODE_SIGN_STYLE, so every target in the generated project received the app profile, including the
// Swift package targets that expo-iap brings in. A package target given the app's profile can fail to
// sign or sign as the wrong identity. This script writes the profile, the manual style, the identity
// and the team into the two app configurations whose PRODUCT_BUNDLE_IDENTIFIER is exactly the app
// bundle id. It removes the four keys from every other configuration.
//
// The old PROVISIONING_PROFILE disposition, stated once and applied the same in every block: one
// plain PROVISIONING_PROFILE line is CLEARED, meaning removed, from an app, test, package, or
// project level configuration alike, and the count removed is named in the result and the report.
// That removal is not fail closed and is never claimed as fail closed. A conditional
// PROVISIONING_PROFILE, or PROVISIONING_PROFILE more than once in any one block, does fail closed,
// exactly like every other guarded signing key.
//
// This script fails closed, without writing, on:
//   * a configuration block this parser cannot see, a duplicate block id, or a nested, unterminated,
//     or nonstandard block closing;
//   * any guarded signing key, current or legacy, repeated inside any one configuration block;
//   * any guarded conditional signing key in any block, quoted as Xcode writes it or unquoted, with
//     one bracket condition or several, such as "CODE_SIGN_IDENTITY[sdk=iphoneos*]";
//   * a profile value carrying a semicolon, a brace, a quote, a backslash, a control character, a
//     comment marker, or build setting variable syntax such as $(PRODUCT_NAME), or a team id that
//     is not exactly ten alphanumerics;
//   * a guarded looking line this parser cannot parse, a trailing comment hiding a key, a second
//     XCBuildConfiguration section, a configuration isa line outside the one section, any line
//     naming XCBuildConfiguration that is not a section marker or a parsed block's isa line
//     (a trailing comment or tight spacing on the isa line itself parses, so neither hides a
//     block), or a stray watched line inside the section but outside any parsed block;
//   * a duplicate or conditional PRODUCT_BUNDLE_IDENTIFIER, an escaped bundle identifier or
//     signing switch value (an identity spelled with a plist escape is refused, never compared
//     raw and waved past as some other app), a duplicate configuration name, a second
//     baseConfigurationReference, any direct key stated twice on one side of the dictionary,
//     watched or not, a
//     conditional or duplicate CODE_SIGNING_ALLOWED or CODE_SIGNING_REQUIRED, or either of those
//     set to anything but YES on an app configuration;
//   * a configuration without exactly one parsed buildSettings dictionary, a second dictionary,
//     any other line whose key is buildSettings or that names it unplaced in code, a quoted or
//     escaped dictionary key included (the word inside a quoted value is string text and no
//     anchor), a watched
//     identity, switch, or signing line outside that dictionary or nested in a list or dictionary
//     inside it, or a line in a configuration this parser cannot place;
//   * an edit that would replace or drop a line beginning or ending inside a block comment or a
//     quoted string, because removing that line would remove comment or quote structure and could
//     unlock commented text into code;
//   * anything other than exactly one Debug and one Release app configuration.

// Identity, switches, and signing keys are read, counted, edited, and read back only as direct
// lines inside the one parsed buildSettings dictionary. The configuration name and the base
// configuration reference are read only as direct lines outside it. A missing signing key is
// inserted immediately before that dictionary's parsed closing line, never at a loose anchor.
// The edited text is read back with the same parser and the full pre edit checks are rerun on it,
// dictionary, conditional and duplicate keys, identity, switches, and unparseable watched lines
// included, before it is returned.
// Hand made fixtures prove none of the real prebuild project, Pods project, or package graph shapes.
// Those stay named residuals until a real generated project is read. Base configuration files are
// UNREAD, plainly: a baseConfigurationReference (an xcconfig, which is exactly where generated
// Pods settings live) is counted and named in the report, and nothing here opens that file, so a
// signing key inside an xcconfig is outside this parser. That is a named residual, not a claim.
// Comments are read as comments: a quote aware strip, the same length and lines as the file,
// blanks block and line comments, and every scan, setting parse, identity read, count, edit,
// and readback reads those comment blanked code lines, never the raw ones. A comment
// naming XCBuildConfiguration or a guarded key, and a full setting shaped line standing inside
// a multiline comment, a bundle identifier, a conditional or duplicate signing key, or all four
// signing keys together, therefore neither hide a block, identify one, sign one in the comment,
// nor false fail a correct one. A key missing from code is inserted immediately before the one
// parsed buildSettings dictionary closing line, so the four keys an app configuration ends with
// stand in code inside that dictionary. A complete comment on an edited line is ordinary and
// stays editable; a line that begins or ends inside a block comment or a quoted string is refused
// before any edit, so no edit can break a comment open or leave a stray closer standing as code.
// Code is scanned after old style plist escapes are decoded for the scan, so an escaped class
// or key spelling such as XCBuild backslash U0043 onfiguration is seen and refused, never
// invisible. The safe direction, also plainly: a non 24 hex id, a compact one line
// configuration, and any code spelling this parser cannot place still refuse. Named false
// fails beyond the generated shape, safe direction and not loosened: an innocent nested
// dictionary inside buildSettings (a second closing line), a list item holding unquoted
// words and a space with no comma, and an unquoted URL whose slashes read as a comment,
// because Xcode writes quoted URLs, one item to a line, and no nested build setting
// dictionary. A real prebuild surprise there is parser shape, not a bad project.
import { readFileSync, writeFileSync } from "node:fs";

export const SIGNING_KEYS = [
  "CODE_SIGN_STYLE",
  "CODE_SIGN_IDENTITY",
  "DEVELOPMENT_TEAM",
  "PROVISIONING_PROFILE_SPECIFIER",
] as const;

/**
 * The old, unqualified profile key. One plain line is cleared from every block and counted in the
 * report. A conditional line, or a second plain line in one block, fails closed. It must not survive
 * on any configuration either way.
 */
export const LEGACY_SIGNING_KEYS = ["PROVISIONING_PROFILE"] as const;

const GUARDED = new Set<string>([...SIGNING_KEYS, ...LEGACY_SIGNING_KEYS]);

/** Identity and signing switch keys held to the same parse or refuse rule as the guarded keys. */
const WATCHED = new Set<string>([
  ...GUARDED,
  "PRODUCT_BUNDLE_IDENTIFIER",
  "CODE_SIGNING_ALLOWED",
  "CODE_SIGNING_REQUIRED",
]);

interface LineState {
  startsInBlock: boolean;
  endsInBlock: boolean;
  startsInQuote: boolean;
  endsInQuote: boolean;
}

interface ConfigBlock {
  id: string;
  label: string;
  lines: string[];
  /** The same lines with comments blanked. Every parse, count, identity, edit, and readback reads these. */
  codeLines: string[];
  /** Comment and quote state at each line boundary, kept in step through every edit. */
  states: LineState[];
  /** Line index of the block header inside the section it was parsed from. */
  start: number;
  /** Line index of the exact block closing line inside that section. */
  end: number;
}

const HEADER = /^\t\t([0-9A-Fa-f]{24}) \/\* (.*?) \*\/ = \{$/;
const CLOSE = "\t\t};";
/**
 * The only closing line allowed inside a block: the buildSettings dictionary, at its depth.
 * Three tabs as Xcode writes it, or a space indented dictionary, and trailing space in the
 * comment blanked code, so a complete trailing comment on the closing line is ordinary.
 * A bare or shallow closing stays nonstandard where it stands.
 */
const isInnerClose = (line: string): boolean => /^(?:\t\t\t| {2,})\};\s*$/.test(line);
/**
 * A configuration isa line in any legal old style plist spelling this parser accepts: spacing
 * around the equals and the semicolon is free (`isa=XCBuildConfiguration;` reads), and a trailing
 * block or line comment after the semicolon is parsed and stripped (`isa = XCBuildConfiguration;
 * with a cfg comment` reads). Exact string equality here made both shapes invisible, block and orphan
 * alike. Anything naming XCBuildConfiguration that is not this line, in a parsed block, or a
 * section marker is refused by the scans below, so a shape this pattern still misses fails
 * closed instead of hiding a configuration.
 */
const ISA_LINE = /^\s*isa\s*=\s*XCBuildConfiguration\s*;\s*(?:\/\*.*\*\/\s*)?(?:\/\/.*)?$/;
const isIsaLine = (line: string): boolean => ISA_LINE.test(line);
const namesWatched = (line: string): string | undefined =>
  [...WATCHED].find((key) => new RegExp(`(^|[^A-Za-z0-9_])${key}([^A-Za-z0-9_]|$)`).test(line));

/**
 * The file with block and line comments blanked to spaces, quote aware, the same length and the
 * same lines, so an index into one is an index into the other. A comment marker inside a quoted
 * string, shell script text included, is string text and stays. Scans read this, so a comment
 * naming the configuration class or a guarded key is a comment, and code after a comment on a
 * later line is still code. An unterminated block comment blanks the rest of the file, which is
 * what it means in the format, and no block inside it parses, because a header must
 * stand in code as well as in the file.
 */
function stripComments(text: string): string {
  const out = text.split("");
  let i = 0;
  while (i < text.length) {
    if (text[i] === '"') {
      i += 1;
      while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
      i += 1;
    } else if (text.startsWith("/*", i) || text.startsWith("//", i)) {
      const block = text[i + 1] === "*";
      const stop = block ? text.indexOf("*/", i + 2) : text.indexOf("\n", i);
      const end = stop < 0 ? text.length : block ? stop + 2 : stop;
      for (let j = i; j < end; j++) if (out[j] !== "\n") out[j] = " ";
      i = end;
    } else i += 1;
  }
  return out.join("");
}

/**
 * Block comment and quoted string state at every line boundary, scanned with the same rules as
 * the comment strip. A line comment ends at its newline and a quote or comment marker inside a
 * comment or a quoted string opens nothing. An edit may replace or drop only a line that begins
 * and ends in plain code: a trailing block comment opener, a leading closer, or half of a quoted
 * string on the edited line would otherwise be removed with the line and unlock the text after it.
 */
function scanLineStates(text: string): LineState[] {
  const states: LineState[] = [];
  let state: "code" | "block" | "line" | "quote" = "code";
  let start: "code" | "block" | "line" | "quote" = state;
  let i = 0;
  while (i <= text.length) {
    if (i === text.length || text[i] === "\n") {
      if (state === "line") state = "code";
      states.push({
        startsInBlock: start === "block",
        endsInBlock: state === "block",
        startsInQuote: start === "quote",
        endsInQuote: state === "quote",
      });
      start = state;
      i += 1;
      continue;
    }
    if (state === "block") {
      if (text.startsWith("*/", i)) {
        state = "code";
        i += 2;
      } else i += 1;
    } else if (state === "line") {
      i += 1;
    } else if (state === "quote") {
      if (text[i] === "\\") i += text[i + 1] === "\n" || text[i + 1] === undefined ? 1 : 2;
      else {
        if (text[i] === '"') state = "code";
        i += 1;
      }
    } else if (text[i] === '"') {
      state = "quote";
      i += 1;
    } else if (text.startsWith("/*", i)) {
      state = "block";
      i += 2;
    } else if (text.startsWith("//", i)) {
      state = "line";
      i += 2;
    } else i += 1;
  }
  return states;
}

/** A code line with quoted strings blanked, for brace and parenthesis depth outside quotes. */
function unquoted(line: string): string {
  const out = line.split("");
  let i = 0;
  while (i < line.length) {
    if (line[i] !== '"') {
      i += 1;
      continue;
    }
    const from = i;
    i += 1;
    while (i < line.length && line[i] !== '"') i += line[i] === "\\" ? 2 : 1;
    i = Math.min(i + 1, line.length);
    for (let j = from; j < i; j++) out[j] = " ";
  }
  return out.join("");
}

/**
 * Old style plist escapes decoded for a scan only, never for an edit: backslash U with four hex
 * digits, and backslash with up to three octal digits. Xcode may decode an escaped isa value or
 * key, so the scans must see the decoded name and refuse a spelling the setting parser cannot
 * place, instead of waving it past as some other word.
 */
const decoded = (line: string): string =>
  line
    .replace(/\\U([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));

/**
 * A setting line, plain or conditional, quoted or unquoted. Xcode quotes the whole conditional key,
 * as in `"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Development";`, and a key can carry more than
 * one bracket condition, as in `"KEY[sdk=iphoneos*][config=Release]"`. Both shapes, the unquoted
 * forms of both, and a quoted plain key parse to the same key name here, so the conditional check,
 * the duplicate check, the clearing filters, and the readback all see exactly the same lines.
 */
function keyOf(line: string): { key: string; conditional: boolean; value: string } | null {
  // A trailing block or line comment after the semicolon is legal old style plist and Xcode writes
  // comments throughout the file, so it is parsed and stripped here. A comment can never make a
  // conditional key or a duplicate invisible.
  const m =
    /^\s*(?:"([A-Za-z_][A-Za-z0-9_]*)((?:\[[^\]"]*\])*)"|([A-Za-z_][A-Za-z0-9_]*)((?:\[[^\]]*\])*))\s*=\s*("(?:[^"\\]|\\.)*"|[^;]*?);\s*(?:\/\*.*\*\/\s*)?(?:\/\/.*)?$/.exec(
      line,
    );
  if (!m) return null;
  const value = m[5].trim();
  return m[1] !== undefined
    ? { key: m[1], conditional: m[2].length > 0, value }
    : { key: m[3], conditional: m[4].length > 0, value };
}

function readSetting(lines: string[], key: string): string | null {
  for (const line of lines) {
    const k = keyOf(line);
    if (k && k.key === key && !k.conditional) {
      return k.value.replace(/^"(.*)"$/, "$1");
    }
  }
  return null;
}

function countSetting(lines: string[], key: string): number {
  return lines.filter((line) => {
    const k = keyOf(line);
    return k !== null && k.key === key && !k.conditional;
  }).length;
}

/**
 * Splits the XCBuildConfiguration section into blocks, line by line, so no block is invisible. Any
 * line outside a parsed block naming XCBuildConfiguration (the begin marker aside) or a watched
 * key is counted as an orphan and fails the run.
 *
 * Block shape fails closed here, before any edit is planned. A duplicate block id throws instead of
 * collapsing two configurations into one. Inside a block the only closing lines allowed are the
 * exact buildSettings closing and the exact block closing, so a nonstandard closing line throws
 * where it stands instead of letting the scan run on. A second header or a second isa line inside a
 * block throws as nested or unterminated, so an unterminated block can never swallow the good block
 * after it, and a block that simply never closes throws at the end of the section.
 */
function parseSection(section: string, codeSection = stripComments(section)): { blocks: ConfigBlock[]; orphans: number } {
  const lines = section.split("\n");
  const code = codeSection.split("\n");
  const lineStates = scanLineStates(section);
  const blocks: ConfigBlock[] = [];
  const seen = new Set<string>();
  let orphans = 0;
  let i = 0;
  while (i < lines.length) {
    const m = HEADER.exec(lines[i]);
    if (
      m &&
      code[i].includes(m[1]) &&
      lines[i + 1] !== undefined &&
      isIsaLine(lines[i + 1]) &&
      (code[i + 1] ?? "").includes("XCBuildConfiguration")
    ) {
      if (seen.has(m[1])) {
        throw new Error(`configuration block id ${m[1]} appears more than once; refusing to guess which block wins`);
      }
      seen.add(m[1]);
      const body: string[] = [];
      const codeBody: string[] = [];
      const stateBody: LineState[] = [];
      let j = i + 2;
      let closed = false;
      for (; j < lines.length; j++) {
        const line = lines[j];
        // Structure stands in code too: a closing line, a header, or a brace inside a
        // multiline comment is comment text, so it can neither close this block early
        // nor refuse a correct one. The header comment is blanked in code, so a real
        // nested header is its 24 hex id and its opening brace there.
        if (code[j] === CLOSE) {
          closed = true;
          break;
        }
        if (/^\t\t[0-9A-Fa-f]{24}\s+= \{$/.test(code[j]) || decoded(code[j]).includes("XCBuildConfiguration")) {
          throw new Error(
            `configuration ${m[1]} is unterminated or carries a nested configuration block; refusing to edit`,
          );
        }
        if (!isInnerClose(code[j]) && /^\s*\}\s*;/.test(code[j])) {
          throw new Error(
            `configuration ${m[1]} carries a nonstandard closing line ${JSON.stringify(line)}; refusing to edit`,
          );
        }
        body.push(line);
        codeBody.push(code[j]);
        stateBody.push(lineStates[j]);
      }
      if (!closed) throw new Error(`configuration ${m[1]} is unterminated: it has no closing brace`);
      blocks.push({ id: m[1], label: m[2], lines: body, codeLines: codeBody, states: stateBody, start: i, end: j });
      i = j + 1;
      continue;
    }
    // An unparsed line inside the section may be blank or the begin marker, and nothing that
    // names a configuration or a watched key. A configuration the header scan cannot place, an
    // isa line in a spelling the pattern refuses, and a stray watched setting floating in the
    // section outside any parsed block all count here and fail the run, never survive quietly.
    if (decoded(code[i]).includes("XCBuildConfiguration") || namesWatched(decoded(code[i]))) {
      orphans += 1;
    }
    i += 1;
  }
  return { blocks, orphans };
}

function quote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

interface BlockShape {
  open: number;
  close: number;
  /** Direct lines inside the one buildSettings dictionary. */
  inside: number[];
  /** Direct lines outside it, where name and the base configuration reference live. */
  outside: number[];
  /** Lines nested in a list or dictionary on either side. No watched key may stand here. */
  nested: number[];
}

const SETTINGS_OPEN = /^\s*buildSettings\s*=\s*\{\s*$/;

/**
 * The decoded key of a direct assignment line, quoted or unquoted, bracket conditions and
 * dotted or hyphen keys included, or null when the line holds no such key. Quoted values are
 * never keys here, so a word inside a string identifies nothing, while a quoted or escaped
 * dictionary key is still seen as the key it is.
 */
function directKey(line: string): string | null {
  const m = /^\s*(?:"((?:[^"\\]|\\.)+)"|([A-Za-z_][A-Za-z0-9_.\-]*(?:\s*\[[^\]]*\])*))\s*=/.exec(line);
  if (!m) return null;
  // Bracket conditions compare as conditions, never as spacing: spaces or tabs around the
  // equals, inside the brackets, before a bracket, or between brackets, and the order of
  // trailing conditions, spell the same key, so a duplicate in any of those spellings is a
  // duplicate. Different conditions stay different keys.
  const tight = decoded(m[1] ?? m[2])
    .replace(/\s+(?=\[)/g, "")
    .replace(/\[[^\]]*\]/g, (seg) => seg.replace(/\s+/g, ""));
  const trailing = /^(.*?)((?:\[[^\]]*\])+)$/.exec(tight);
  return trailing ? trailing[1] + [...trailing[2].matchAll(/\[[^\]]*\]/g)].map((g) => g[0]).sort().join("") : tight;
}

/**
 * The one buildSettings dictionary of a configuration, parsed, never a loose anchor. Exactly one
 * opening line and its one closing line after it are required, and any other line whose key
 * is buildSettings, quoted, escaped, compact, or a second dictionary included, or that names
 * it unplaced in code outside a quoted string, refuses the block. The word inside a quoted
 * value is string text, no anchor, and refuses nothing. Brace and parenthesis depth outside quoted strings
 * separates direct lines from list and nested dictionary lines on both sides, and a list or
 * dictionary left open at a boundary, or closing past one, refuses too. A quoted string carried
 * across a line in a configuration is refused as a shape this line parser cannot place safely.
 */
function shapeOf(block: ConfigBlock): BlockShape {
  if (block.states.some((s) => s.startsInQuote || s.endsInQuote)) {
    throw new Error(`configuration ${block.label} carries a quoted string across a line; refusing to edit`);
  }
  const opens = block.codeLines.flatMap((line, i) => (SETTINGS_OPEN.test(line) ? [i] : []));
  const mentions = block.codeLines.flatMap((line, i) =>
    directKey(line) === "buildSettings" ||
    (directKey(line) === null && /(^|[^A-Za-z0-9_])buildSettings([^A-Za-z0-9_]|$)/.test(decoded(unquoted(line))))
      ? [i]
      : [],
  );
  if (mentions.some((i) => !opens.includes(i))) {
    throw new Error(
      `configuration ${block.label} carries a buildSettings line that is not its one parsed dictionary opening, a quoted or escaped dictionary key included; refusing to edit`,
    );
  }
  if (opens.length !== 1) {
    throw new Error(
      `configuration ${block.label} holds ${opens.length} buildSettings dictionaries, not exactly one; refusing to edit`,
    );
  }
  const closes = block.codeLines.flatMap((line, i) => (isInnerClose(line) ? [i] : []));
  if (closes.length !== 1 || closes[0] <= opens[0]) {
    throw new Error(
      `configuration ${block.label} does not hold exactly one buildSettings closing line after its opening; refusing to edit`,
    );
  }
  const nested: number[] = [];
  const walk = (from: number, to: number): number[] => {
    const direct: number[] = [];
    let depth = 0;
    for (let i = from; i < to; i++) {
      (depth === 0 ? direct : nested).push(i);
      for (const ch of unquoted(block.codeLines[i])) {
        if (ch === "{" || ch === "(") depth += 1;
        if (ch === "}" || ch === ")") depth -= 1;
      }
      if (depth < 0) {
        throw new Error(`configuration ${block.label} carries a closing brace or parenthesis this parser cannot place; refusing to edit`);
      }
    }
    if (depth !== 0) {
      throw new Error(`configuration ${block.label} leaves a list or dictionary open at a buildSettings boundary; refusing to edit`);
    }
    return direct;
  };
  const before = walk(0, opens[0]);
  const inside = walk(opens[0] + 1, closes[0]);
  const after = walk(closes[0] + 1, block.codeLines.length);
  return { open: opens[0], close: closes[0], inside, outside: [...before, ...after], nested };
}

const GENERIC_KEY = String.raw`(?:"(?:[^"\\]|\\.)+"|[A-Za-z_][A-Za-z0-9_.\-]*(?:\[[^\]]*\])*)`;
/** A direct line this parser can place: blank, one assignment, or a container opening. */
function directPlaceable(line: string): boolean {
  const t = line.trim();
  return (
    !t ||
    keyOf(line) !== null ||
    new RegExp(`^${GENERIC_KEY}\\s*=.*;$`).test(t) ||
    new RegExp(`^${GENERIC_KEY}\\s*=\\s*[\\(\\{]`).test(t)
  );
}
/** A nested line: a dictionary entry, a container edge, or a list item, never bare prose. */
function nestedPlaceable(line: string): boolean {
  const t = line.trim();
  return (
    directPlaceable(line) ||
    /^[\]\)\}]+[;,]?$/.test(t) ||
    /^[\(\{]$/.test(t) ||
    t.endsWith(",") ||
    /^"(?:[^"\\]|\\.)*"$/.test(t) ||
    !/\s/.test(t)
  );
}

const linesAt = (block: ConfigBlock, at: number[]): string[] => at.map((i) => block.codeLines[i]);
const startsWithKey = (line: string, key: string): boolean =>
  new RegExp(`^\\s*(?:"${key}"|${key})(?![A-Za-z0-9_])`).test(line);

/**
 * Every structural and watched key check for one block, run before the edit and again in full on
 * the edited text. Watched identity, switch, and signing lines stand only as direct, parseable,
 * unconditioned, unduplicated lines inside the dictionary; outside or nested, conditional,
 * duplicated, or unparseable, they refuse. Name and the base configuration reference are direct
 * outside lines only, so the same words as a build setting inside identify and count nothing.
 * A line this parser cannot place, bare prose and a stray comment closer included, refuses.
 */
function checkBlock(block: ConfigBlock): BlockShape {
  const shape = shapeOf(block);
  for (const i of shape.nested) {
    const named = namesWatched(decoded(block.codeLines[i]));
    if (named) {
      throw new Error(
        `configuration ${block.label} carries a ${named} line nested in a list or dictionary, not as a direct build setting; refusing to edit`,
      );
    }
    if (!nestedPlaceable(block.codeLines[i])) {
      throw new Error(`configuration ${block.label} carries a line this parser cannot place: ${JSON.stringify(block.lines[i].trim())}; refusing to edit`);
    }
  }
  for (const i of shape.outside) {
    const code = block.codeLines[i];
    const k = keyOf(code);
    const named = k && WATCHED.has(k.key) ? k.key : !k ? namesWatched(decoded(code)) : undefined;
    if (named) {
      throw new Error(
        `configuration ${block.label} carries a ${named} line outside its buildSettings dictionary; refusing to edit`,
      );
    }
    for (const key of ["name", "baseConfigurationReference"]) {
      if (startsWithKey(code, key) && !(k && k.key === key && !k.conditional)) {
        throw new Error(`configuration ${block.label} carries a ${key} line this parser cannot parse; refusing to edit`);
      }
    }
    if (!directPlaceable(code)) {
      throw new Error(`configuration ${block.label} carries a line this parser cannot place: ${JSON.stringify(block.lines[i].trim())}; refusing to edit`);
    }
  }
  for (const i of shape.inside) {
    const code = block.codeLines[i];
    const k = keyOf(code);
    if (!k) {
      const named = namesWatched(decoded(code));
      if (named) {
        throw new Error(
          `configuration ${block.label} carries a ${named} line this parser cannot parse: ${JSON.stringify(block.lines[i].trim())}; refusing to edit`,
        );
      }
    } else if (WATCHED.has(k.key) && k.conditional) {
      throw new Error(
        `configuration ${block.label} carries a conditional ${GUARDED.has(k.key) ? "signing key" : "identity or signing switch key"} ${k.key}[...]; refusing to edit`,
      );
    }
    if (!directPlaceable(code)) {
      throw new Error(`configuration ${block.label} carries a line this parser cannot place: ${JSON.stringify(block.lines[i].trim())}; refusing to edit`);
    }
  }
  for (const key of WATCHED) {
    if (countSetting(linesAt(block, shape.inside), key) > 1) {
      throw new Error(`configuration ${block.label} has ${key} more than once; refusing to guess which one wins`);
    }
  }
  if (countSetting(linesAt(block, shape.outside), "name") > 1) {
    throw new Error(`configuration ${block.label} has name more than once; refusing to guess which one wins`);
  }
  // No direct key twice on one side of the dictionary, watched or not: a second
  // baseConfigurationReference or a duplicated ordinary setting is a dictionary this parser
  // cannot honestly call one value, exactly like a duplicated signing key. The same word
  // inside and outside stays ordinary, a name build setting beside the configuration name
  // included, bracket spacing and condition order normalized, and different bracket
  // conditions are different keys.
  for (const side of [shape.inside, shape.outside]) {
    const seen = new Set<string>();
    for (const i of side) {
      const key = directKey(block.codeLines[i]);
      if (key === null) continue;
      if (seen.has(key)) {
        throw new Error(`configuration ${block.label} has ${key} more than once; refusing to guess which one wins`);
      }
      seen.add(key);
    }
  }
  // Identity and switches are compared as values, so an escape in one is refused outright
  // instead of compared raw: a bundle identifier spelled with a unicode or octal escape
  // could be this app wearing another spelling, and no generated identity needs an escape.
  for (const i of shape.inside) {
    const k = keyOf(block.codeLines[i]);
    if (
      k &&
      ["PRODUCT_BUNDLE_IDENTIFIER", "CODE_SIGNING_ALLOWED", "CODE_SIGNING_REQUIRED"].includes(k.key) &&
      k.value.includes("\\")
    ) {
      throw new Error(
        `configuration ${block.label} carries an escaped ${k.key} value; refusing to compare an escaped identity raw`,
      );
    }
  }
  return shape;
}

/** The full checks over every block: structure, identity in the dictionary, names, and switches. */
function checkedBlocks(
  blocks: ConfigBlock[],
  bundleId: string,
): { shapes: Map<ConfigBlock, BlockShape>; app: ConfigBlock[] } {
  const shapes = new Map(blocks.map((block) => [block, checkBlock(block)]));
  const inside = (b: ConfigBlock) => linesAt(b, shapes.get(b)!.inside);
  const outside = (b: ConfigBlock) => linesAt(b, shapes.get(b)!.outside);
  const app = blocks.filter((b) => readSetting(inside(b), "PRODUCT_BUNDLE_IDENTIFIER") === bundleId);
  if (app.length === 0) throw new Error(`no build configuration carries ${bundleId}`);
  const names = app.map((b) => readSetting(outside(b), "name") ?? b.label).sort();
  if (app.length !== 2 || names[0] !== "Debug" || names[1] !== "Release") {
    throw new Error(
      `the app configurations are not exactly one Debug and one Release (found ${app.length}: ${names.join(", ")})`,
    );
  }
  for (const block of app) {
    for (const key of ["CODE_SIGNING_ALLOWED", "CODE_SIGNING_REQUIRED"]) {
      const value = readSetting(inside(block), key);
      if (value !== null && value !== "YES") {
        throw new Error(
          `app configuration ${block.label} carries ${key} = ${value}, which would fight the manual signing this script sets; refusing to edit`,
        );
      }
    }
  }
  return { shapes, app };
}

/**
 * No edit removes comment or quote structure. A line beginning or ending inside a block comment
 * or a quoted string, a setting with a trailing comment opener or a leading closer included, is
 * refused whole instead of replaced or dropped, so commented switches, identity, and prose can
 * never be unlocked into code with a stray closer left standing.
 */
function assertEditable(block: ConfigBlock, at: number): void {
  const s = block.states[at];
  if (s.startsInBlock || s.endsInBlock || s.startsInQuote || s.endsInQuote) {
    throw new Error(
      `configuration ${block.label} carries an edited line that begins or ends inside a block comment or a quoted string; refusing to remove comment structure`,
    );
  }
}

function setSetting(block: ConfigBlock, key: string, value: string): void {
  const written = `\t\t\t\t${key} = ${value};`;
  const shape = checkBlock(block);
  const at = shape.inside.find((i) => {
    const k = keyOf(block.codeLines[i]);
    return k !== null && k.key === key && !k.conditional;
  });
  if (at !== undefined) {
    assertEditable(block, at);
    block.lines[at] = written;
    block.codeLines[at] = written;
    return;
  }
  // Immediately before the parsed dictionary closing line, whose own line stands in code, so a
  // comment opener on the opening line or a spoofed anchor can never swallow the inserted key.
  block.lines.splice(shape.close, 0, written);
  block.codeLines.splice(shape.close, 0, written);
  block.states.splice(shape.close, 0, {
    startsInBlock: false,
    endsInBlock: false,
    startsInQuote: false,
    endsInQuote: false,
  });
}

/** Drop direct dictionary lines a filter refuses, keeping every parallel array in step. */
function dropCodeLines(block: ConfigBlock, drop: (code: string) => boolean): number {
  const shape = checkBlock(block);
  const gone = new Set(shape.inside.filter((i) => drop(block.codeLines[i])));
  for (const i of gone) assertEditable(block, i);
  block.lines = block.lines.filter((_, i) => !gone.has(i));
  block.codeLines = block.codeLines.filter((_, i) => !gone.has(i));
  block.states = block.states.filter((_, i) => !gone.has(i));
  return gone.size;
}

/**
 * A value that would need escaping is refused, not written half quoted. Strict on purpose: even
 * inside the quoted value this script writes, a semicolon, a brace, a quote, a backslash, a control
 * character such as a newline or a tab, or a comment marker refuses the value outright. A real
 * profile name needs none of them, and refusing is cheaper than proving each one survives Xcode.
 */
function checkPlain(label: string, value: string): void {
  if (!value || value !== value.trim()) throw new Error(`${label} is empty or has surrounding space`);
  if (/["\\;{}$`]/.test(value) || /[\u0000-\u001f\u007f]/.test(value) || /\/\*|\*\/|\/\//.test(value)) {
    throw new Error(`${label} ${JSON.stringify(value)} would need escaping; refusing to edit the project`);
  }
}

export interface SigningScopeOptions {
  /** The app bundle id. Only configurations that carry it get the app profile. */
  bundleId: string;
  /** The provisioning profile name. */
  profile: string;
  /** The Apple team id. */
  team: string;
}

export interface SigningScopeResult {
  /** The whole project file, edited. */
  text: string;
  /** The app configurations that were signed. */
  signed: { id: string; name: string }[];
  /** The other configurations the signing keys were removed from. */
  cleared: { id: string; name: string }[];
  /**
   * How many single plain PROVISIONING_PROFILE lines were cleared, counted across every block. This
   * is the stated disposition of the old key: cleared and counted, never a silent removal and never
   * claimed as fail closed. Conditional or duplicated legacy lines throw before this is reached.
   */
  legacyCleared: number;
  /** baseConfigurationReference lines seen. Their xcconfig files are unread; a named residual. */
  baseConfigurationReferences: number;
}

/**
 * Scope manual signing to the app configurations. Throws on any doubt about which configurations are
 * the app, the shape of a block, or a value, so a bad project fails before the archive instead of
 * shipping a wrongly signed app.
 */
export function scopeSigning(pbxproj: string, opts: SigningScopeOptions): SigningScopeResult {
  // A CRLF project is the same project: read it with plain line endings and write it back
  // that way, as Xcode writes it, instead of refusing every line for its carriage return.
  pbxproj = pbxproj.replace(/\r\n/g, "\n");
  if (!opts.bundleId || !opts.profile || !opts.team) throw new Error("bundle id, profile and team are all required");
  checkPlain("profile", opts.profile);
  if (!/^[A-Za-z0-9]{10}$/.test(opts.team)) {
    throw new Error(`team ${JSON.stringify(opts.team)} is not a ten character Apple team id`);
  }

  const BEGIN = "/* Begin XCBuildConfiguration section */";
  const END = "/* End XCBuildConfiguration section */";
  const begins = pbxproj.split(BEGIN).length - 1;
  const ends = pbxproj.split(END).length - 1;
  if (begins !== 1 || ends !== 1) {
    throw new Error(
      `the project holds ${begins} XCBuildConfiguration begin markers and ${ends} end markers, not exactly one section; refusing to edit`,
    );
  }
  const start = pbxproj.indexOf(BEGIN);
  const end = pbxproj.indexOf(END);
  if (end < start) throw new Error("no XCBuildConfiguration section in the project file");
  const section = pbxproj.slice(start, end);
  // A configuration block outside the one section is a block this parser cannot see in place, so
  // any configuration isa line before or after the section fails closed, never silently survives.
  const codeText = stripComments(pbxproj);
  const outside = `${codeText.slice(0, start)}\n${codeText.slice(end)}`;
  // Any line naming XCBuildConfiguration out here, the end marker aside, in any isa spelling or
  // none: pbxproj sections are only comments, so a configuration object can sit anywhere in the
  // objects dictionary. Watched keys are not scanned out here, on purpose and stated: shell
  // script phases in a generated project can name signing settings in script text, and build
  // settings live in configurations, which this scan forces into the one section.
  if (
    outside
      .split("\n")
      .some((line) => decoded(line).includes("XCBuildConfiguration"))
  ) {
    throw new Error("a build configuration block sits outside the one XCBuildConfiguration section; refusing to edit");
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(opts.bundleId)) {
    throw new Error(`bundle id ${JSON.stringify(opts.bundleId)} is not a plain bundle identifier`);
  }

  const parsed = parseSection(section, codeText.slice(start, end));
  if (parsed.orphans) {
    throw new Error(`${parsed.orphans} build configuration block(s) could not be parsed; refusing to edit`);
  }
  if (parsed.blocks.length === 0) throw new Error("no build configurations found in the project file");

  // Every block, app, test, package, and project level alike: exactly one parsed dictionary,
  // watched lines direct inside it only, no conditional or duplicate guarded key, and no line
  // this parser cannot place. Identity and switches come from the dictionary, names from outside
  // it. Nothing here is filtered away quietly. The one plain legacy line a block may carry is
  // cleared and counted below, which is its stated disposition, not a fail closed claim.
  const before = checkedBlocks(parsed.blocks, opts.bundleId);
  const app = before.app;
  const baseConfigurationReferences = parsed.blocks.reduce(
    (n, block) => n + countSetting(linesAt(block, before.shapes.get(block)!.outside), "baseConfigurationReference"),
    0,
  );
  const signed: { id: string; name: string }[] = [];
  const cleared: { id: string; name: string }[] = [];
  let legacyCleared = 0;
  for (const block of parsed.blocks) {
    const name = readSetting(linesAt(block, before.shapes.get(block)!.outside), "name") ?? block.label;
    // The old unqualified profile key would compete with the specifier. Its one disposition, the
    // same in every block: the single plain line the checks above allowed is cleared here and
    // counted, app and non app alike, before the app keys are written or the rest are removed.
    legacyCleared += dropCodeLines(block, (code) => {
      const k = keyOf(code);
      return !!(k && !k.conditional && (LEGACY_SIGNING_KEYS as readonly string[]).includes(k.key));
    });
    if (app.includes(block)) {
      setSetting(block, "CODE_SIGN_STYLE", "Manual");
      setSetting(block, "CODE_SIGN_IDENTITY", quote("Apple Distribution"));
      setSetting(block, "DEVELOPMENT_TEAM", opts.team);
      setSetting(block, "PROVISIONING_PROFILE_SPECIFIER", quote(opts.profile));
      signed.push({ id: block.id, name });
    } else {
      dropCodeLines(block, (code) => {
        const k = keyOf(code);
        return !!(k && !k.conditional && GUARDED.has(k.key));
      });
      cleared.push({ id: block.id, name });
    }
  }

  // Rebuild from the line ranges the parser already proved, keyed by position rather than by id, so
  // no second scan can run past a closing line and no map can collapse two blocks into one.
  const lines = section.split("\n");
  const byStart = new Map(parsed.blocks.map((block) => [block.start, block]));
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const block = byStart.get(i);
    if (block) {
      out.push(lines[block.start], lines[block.start + 1], ...block.lines, CLOSE);
      i = block.end + 1;
      continue;
    }
    out.push(lines[i]);
    i += 1;
  }
  const outSection = out.join("\n");
  const text = pbxproj.slice(0, start) + outSection + pbxproj.slice(end);

  // Read the result back from the same parser and rerun the full pre edit checks on the edited
  // text, dictionary binding, conditional and duplicate keys, identity, switches, and unparseable
  // watched or unplaceable lines included, then recount every guarded key as a direct dictionary
  // line. Nothing outside the app configurations may carry a signing key, the old profile key may
  // survive nowhere, and every app configuration must carry exactly one of each current key inside
  // its dictionary at the expected value, with the same blocks in the same order.
  const after = parseSection(outSection);
  if (after.orphans) throw new Error("the edited project has a configuration block the parser cannot see");
  if (
    after.blocks.length !== parsed.blocks.length ||
    after.blocks.some((block, at) => block.id !== parsed.blocks[at].id)
  ) {
    throw new Error("the edited project does not hold the same configuration blocks in the same order");
  }
  const rechecked = checkedBlocks(after.blocks, opts.bundleId);
  if (rechecked.app.map((b) => b.id).join() !== app.map((b) => b.id).join()) {
    throw new Error("the edited project does not identify the same app configurations");
  }
  for (const block of after.blocks) {
    const inside = linesAt(block, rechecked.shapes.get(block)!.inside);
    const isApp = rechecked.app.includes(block);
    for (const key of GUARDED) {
      const n = countSetting(inside, key);
      if (!isApp && n > 0) throw new Error(`configuration ${block.label} still carries ${key} after the edit`);
      if (isApp && n > 1) throw new Error(`configuration ${block.label} carries ${key} twice after the edit`);
      if (isApp && n > 0 && (LEGACY_SIGNING_KEYS as readonly string[]).includes(key)) {
        throw new Error(`configuration ${block.label} still carries the old ${key} after the edit`);
      }
      if (isApp && n === 0 && (SIGNING_KEYS as readonly string[]).includes(key)) {
        throw new Error(`configuration ${block.label} lost ${key} in the edit`);
      }
    }
    if (!isApp) continue;
    if (readSetting(inside, "CODE_SIGN_STYLE") !== "Manual") throw new Error(`configuration ${block.label} is not Manual`);
    if (readSetting(inside, "CODE_SIGN_IDENTITY") !== "Apple Distribution") {
      throw new Error(`configuration ${block.label} does not carry the distribution identity`);
    }
    if (readSetting(inside, "DEVELOPMENT_TEAM") !== opts.team) {
      throw new Error(`configuration ${block.label} does not carry the team id`);
    }
    if (readSetting(inside, "PROVISIONING_PROFILE_SPECIFIER") !== opts.profile) {
      throw new Error(`configuration ${block.label} does not carry the profile`);
    }
  }

  return { text, signed, cleared, legacyCleared, baseConfigurationReferences };
}

export function signingReport(file: string, result: SigningScopeResult, opts: SigningScopeOptions): string {
  return [
    `project: ${file}`,
    `app bundle id: ${opts.bundleId}`,
    `profile: ${opts.profile}`,
    `team: ${opts.team}`,
    `signed configurations (${result.signed.length}): ${result.signed.map((c) => `${c.name} ${c.id}`).join(", ")}`,
    `cleared configurations (${result.cleared.length}): ${result.cleared.map((c) => `${c.name} ${c.id}`).join(", ")}`,
    `signing keys set: 4 (${SIGNING_KEYS.join(", ")})`,
    `old profile key disposition: one plain ${LEGACY_SIGNING_KEYS.join(", ")} line is cleared from any block and counted here, ${result.legacyCleared} cleared in this run. That clearing is not fail closed. A conditional or duplicated old profile key fails closed before any edit.`,
    "buildSettings: exactly one parsed dictionary per configuration. Identity, switches, and signing keys stand only as direct lines inside it, and the full checks were rerun on the edited text, conditional, duplicate, unparseable, and unplaceable lines included. No edit removes comment structure.",
    `base configuration files: UNREAD. ${result.baseConfigurationReferences} baseConfigurationReference line(s) seen and counted; no xcconfig was opened, so a signing key inside one is outside this parser and stays a named residual.`,
    "residual: the real prebuild project, Pods project, package graph, and xcconfig shapes are not proved by fixtures.",
    "global xcodebuild flags set by this script: none. The workflow still passes OTHER_CODE_SIGN_FLAGS=--keychain for the temporary keychain, and that flag carries no profile, style, team or identity.",
    "exposure: the profile name and the team id appear in this report and in the run log. They are identifiers, not credential values.",
    "signing scope: PASS. Only the app configurations carry the app profile.",
  ].join("\n");
}

function main(argv: string[]): number {
  const arg: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!key.startsWith("--") || argv[i + 1] === undefined) {
      console.error("usage: ios-signing-scope.ts --project <pbxproj> --bundle-id <id> --profile <name> --team <team> [--report <file>]");
      return 2;
    }
    arg[key.slice(2)] = argv[i + 1];
  }
  const { project, "bundle-id": bundleId, profile, team, report } = arg;
  if (!project || !bundleId || !profile || !team) {
    console.error("usage: ios-signing-scope.ts --project <pbxproj> --bundle-id <id> --profile <name> --team <team> [--report <file>]");
    return 2;
  }
  let text: string;
  try {
    text = readFileSync(project, "utf8");
  } catch {
    console.error(`FAIL: cannot read ${project}`);
    return 1;
  }
  let result: SigningScopeResult;
  try {
    result = scopeSigning(text, { bundleId, profile, team });
  } catch (err) {
    console.error(`FAIL: ${err instanceof Error ? err.message : String(err)}`);
    console.error("FAIL CLOSED: the project was not edited, so no signing change was made.");
    return 1;
  }
  writeFileSync(project, result.text);
  const lines = signingReport(project, result, { bundleId, profile, team });
  console.log(lines);
  if (report) writeFileSync(report, `${lines}\n`);
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith("ios-signing-scope.ts")) {
  process.exit(main(process.argv.slice(2)));
}
