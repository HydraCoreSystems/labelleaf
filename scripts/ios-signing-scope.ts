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
// exactly like every other guarded signing key apart from the one generated identity form below.
//
// The one generated conditional identity, stated once. The first real build run, GitHub run
// 49463892395 on December 14, 2026, branch labelleaf-vc4 at
// 7b9541c2aec36732274d71c9345630528273994d, store build number 1, build number 2, upload off,
// failed closed at the step that scopes manual signing to the app target configurations only:
// configuration Debug carries a conditional signing key CODE_SIGN_IDENTITY[...], refusing to
// edit. No IPA was produced. That failure named a Debug configuration and the conditional key;
// it did not by itself prove the rest of the real generated project shape. Standard Xcode and
// Expo generated projects commonly carry a quoted project level line such as
// "CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "iPhone Developer"; in Debug and Release configurations
// with no PRODUCT_BUNDLE_IDENTIFIER, and an app configuration may carry that exact generated
// conditional. This parser therefore reads the actual bracket condition and recognizes only one
// form: a single direct buildSettings line for CODE_SIGN_IDENTITY with raw bracket content exactly
// sdk=iphoneos*, no whitespace or comment normalization of any kind, quoted or unquoted as this
// parser already allows, with a plain parseable value carrying no escape, no control character
// (C0, delete, or C1 U+0080 through U+009F), and no dollar at all, so no build
// setting variable syntax in any spelling. That line is allowed only in a Debug or Release
// configuration carrying exactly the requested bundle id, or in a Debug or Release project
// level configuration carrying no PRODUCT_BUNDLE_IDENTIFIER. No bundle alone is never proof of
// project level: when that allowance is needed, the one plain top level rootObject must name
// the one PBXProject object, and that project must resolve through its one
// buildConfigurationList to one XCConfigurationList whose buildConfigurations ids name that
// block. The configuration ownership graph is closed in that proof and no wider: every
// XCConfigurationList is named by exactly one buildConfigurationList, the project's or one
// native, aggregate, or legacy target's (an arbitrary or dependency reference to a list id
// is outside that count and not proved), every such target carries its own list, every
// configuration is owned exactly once and carries exactly one explicit nonempty direct name
// line, unescaped and free of controls and invisible format characters, quoted plain and unquoted spellings read as the same
// name, unique within its list, never the header comment, the app Debug and Release read
// from those explicit lines stand in the same list under exactly one PBXNativeTarget, and
// the project plain targets list names exactly the target objects, that app target included,
// with no duplicate or unanswered id. A uniquely named extra configuration, a Beta included,
// and lists that do not mirror each other's names are not refused by that graph. That proof
// reads the whole file as an old style plist, every object in the one objects dictionary,
// sections included because sections are only comments, with keys and isa values judged in
// context and ordinary quoted values left ordinary, the stated scan exceptions aside:
// XCBuildConfiguration in decoded comment blanked code on any line but a parsed configuration block isa
// line refuses, a line inside the configuration section but outside a parsed block naming a
// watched key refuses, and spaced old style plist data refuses in the whole parse. Only
// configuration blocks are forced into the one section. Section markers are comments, so in a
// proof run a plain top level rootObject, or a plain PBXProject, native, aggregate, or legacy
// target, XCConfigurationList, or ordinary object standing between those markers as a direct
// entry where the whole plist places it, is judged under the same graph and line rules as the
// same entry elsewhere, the scan exceptions just stated aside; its section position alone
// neither hides it nor refuses it, and no unambiguous placement is false failed for standing
// there. A duplicate, sharing, compact, quoted, escaped, conditional, nested, or stray ownership
// object or key between the markers is still an object or key in code and fails under those same
// rules. In code, missing, duplicate, ambiguous, unparseable, quoted or escaped ids and
// ownership keys, or compact, conditional, nested, stray, shared, unowned, unreferenced, or
// mismatched root, target, list, or configuration ownership that breaks the graph or line rules
// above therefore fails closed whether it stands alone or beside a plain proof, between the
// configuration markers or elsewhere. Commented text is no object and supplies no proof.
// Indentation restrictions are exactly these, no wider than the parser. Every run: a
// configuration block header, exactly two tabs; its closing, exactly two tabs and }; with
// nothing else on the comment blanked line, so trailing whitespace or a trailing comment there
// refuses; and its one buildSettings closing, exactly three tabs or two or more ordinary spaces
// and };, with optional trailing whitespace in the comment blanked code, a complete trailing
// comment blanked to spaces included, so no indentation, one space, nonbreaking spaces, two or
// four tabs, and tabs mixed with a space there refuse. A proof run only, in addition: the
// rootObject line, one tab; the header and object closing of an ownership object, meaning an
// object that is a PBXProject, an XCConfigurationList, or a native, aggregate, or legacy target,
// or that carries a direct buildConfigurationList, buildConfigurations, or targets entry, two
// tabs; that object's isa line, three tabs; the buildConfigurationList line of the project and
// of each target, the PBXProject targets opening, and each XCConfigurationList
// buildConfigurations opening, three tabs. A configuration isa line, its buildSettings opening,
// and every other configuration body line but the buildSettings closing, and a targets or
// buildConfigurations item line holding one plain id alone and its list closing line, may carry
// any leading whitespace or none, spaces, tabs, and a nonbreaking space included. No other line
// has an indentation restriction in this parser, though its token, shape, scan, and graph rules
// still apply. Other
// references are not proved and not claimed: mainGroup, phases, file references,
// dependencies, arbitrary references to a list id, productType, target names and product
// references, configuration mirroring across lists, defaultConfigurationName, archive and
// object versions, extra top level keys, and an unknown ordinary isa stand outside this graph.
// A project needing no no bundle conditional is not made
// to carry that proof. It is removed before any plain
// signing key is written or cleared, counted in the result, and named in the report, so it can
// never compete with the plain manual identity. That removal is a stated disposition of one
// generated form, never a general conditional key allowance. A foreign bundle configuration, a
// strangely named no bundle configuration, or any ambiguous location fails closed.
//
// This script fails closed, without writing, on:
//   * a configuration block this parser cannot see, a duplicate block id, or a nested, unterminated,
//     or nonstandard block closing;
//   * any guarded signing key, current or legacy, repeated inside any one configuration block,
//     a duplicated recognized generated conditional identity included;
//   * every conditional watched key apart from the one generated identity form above, in any
//     block, quoted as Xcode writes it or unquoted: other SDKs, the simulator, config
//     conditions, several conditions, conditional style, team, profile, legacy profile, bundle
//     id, or signing switches, and that generated form with an escaped key, condition, or
//     value, a variable value, or an ineligible name or bundle;
//   * a profile value carrying a semicolon, a brace, a quote, a backslash, a control character, a
//     comment marker, or build setting variable syntax such as $(PRODUCT_NAME), or a team id that
//     is not exactly ten alphanumerics;
//   * a guarded looking line this parser cannot parse, a trailing comment hiding a key, a second
//     XCBuildConfiguration section, a configuration isa line outside the one section, any line
//     naming XCBuildConfiguration in decoded comment blanked code that is not a parsed block's isa line
//     (the markers are comments, and a trailing comment or tight spacing on the isa line itself
//     parses, so neither hides a block), or any line inside the section but outside a parsed
//     block naming a watched key;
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
// Hand made fixtures prove none of the real prebuild project, Pods project, or package graph
// shapes beyond the one fact the December 14, 2026 real run established, that a Debug
// configuration carried a conditional CODE_SIGN_IDENTITY and this step failed closed with no
// IPA. The rest of those shapes stay named residuals until a real generated project is read
// through this step. Base configuration files are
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
// Code is scanned after old style plist escapes are decoded for the scan, unicode, octal,
// standard control escapes, and a backslash before an ordinary character included, so an
// escaped class or watched key spelling is seen and refused, never invisible. Ordinary quoted
// values and comments stay values and comments. A project level plain CODE_SIGNING_ALLOWED or
// CODE_SIGNING_REQUIRED set to NO is preexisting switch scope outside the app switch check and
// survives, stated plainly as a residual rather than silently inherited. The safe direction, also plainly: a non 24 hex id, a compact one line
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
 * The only closing line allowed inside a block: the buildSettings dictionary. Exactly three
 * tabs as Xcode writes it, or two or more ordinary spaces, then }; and optional trailing
 * whitespace in the comment blanked code, so a complete trailing comment on the closing line
 * is ordinary. No indentation, one space, nonbreaking spaces, two or four tabs, and tabs mixed
 * with a space stay nonstandard where they stand. This restriction is stated wherever the
 * indentation rules are claimed, repair15, after repair14 audit B measured it unenumerated.
 */
const isInnerClose = (line: string): boolean => /^(?:\t\t\t| {2,})\};\s*$/.test(line);
/**
 * A configuration isa line in any legal old style plist spelling this parser accepts: spacing
 * around the equals and the semicolon is free (`isa=XCBuildConfiguration;` reads), and a trailing
 * block or line comment after the semicolon is parsed and stripped (`isa = XCBuildConfiguration;
 * with a cfg comment` reads). Exact string equality here made both shapes invisible, block and orphan
 * alike. Anything naming XCBuildConfiguration in decoded comment blanked code that is not this line
 * in a parsed block is refused by the scans below, the markers being comments, so a shape
 * this pattern still misses fails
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
 * digits, backslash with up to three octal digits, the standard control escapes, and a backslash
 * before any other ordinary character, which decodes to that character. Xcode may decode an
 * escaped isa value or key, so the scans must see the decoded name and refuse a spelling the
 * setting parser cannot place, instead of waving it past as some other word. A lowercase u is
 * no old style plist unicode escape and decodes only to the letter u.
 */
const ESCAPES: Record<string, string> = {
  a: "\u0007", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\u000b",
};
const decoded = (line: string): string =>
  line.replace(/\\(?:U([0-9A-Fa-f]{4})|([0-7]{1,3})|(.))/g, (_, hex, oct, ch) =>
    hex !== undefined
      ? String.fromCharCode(parseInt(hex, 16))
      : oct !== undefined
        ? String.fromCharCode(parseInt(oct, 8))
        : (ESCAPES[ch] ?? ch),
  );

/**
 * A setting line, plain or conditional, quoted or unquoted. Xcode quotes the whole conditional key,
 * as in `"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Development";`, and a key can carry more than
 * one bracket condition, as in `"KEY[sdk=iphoneos*][config=Release]"`. Both shapes, the unquoted
 * forms of both, and a quoted plain key parse to the same key name here, so the conditional check,
 * the duplicate check, the clearing filters, and the readback all see exactly the same lines. The
 * actual bracket conditions are kept raw, exactly as they stand in the comment blanked code,
 * so the allowance can demand the one exact generated condition and no whitespace deletion or
 * comment blanking can manufacture it. Duplicate recognition normalizes separately in
 * directKey, where varied spellings of one key must still read as a duplicate.
 */
interface SettingLine {
  key: string;
  conditional: boolean;
  /** Each raw bracket condition, in the order written, never whitespace normalized. */
  conditions: string[];
  value: string;
}

function keyOf(line: string): SettingLine | null {
  // A trailing block or line comment after the semicolon is legal old style plist and Xcode writes
  // comments throughout the file, so it is parsed and stripped here. A comment can never make a
  // conditional key or a duplicate invisible.
  const m =
    /^\s*(?:"([A-Za-z_][A-Za-z0-9_]*)((?:\[[^\]"]*\])*)"|([A-Za-z_][A-Za-z0-9_]*)((?:\[[^\]]*\])*))\s*=\s*("(?:[^"\\]|\\.)*"|[^;]*?);\s*(?:\/\*.*\*\/\s*)?(?:\/\/.*)?$/.exec(
      line,
    );
  if (!m) return null;
  const value = m[5].trim();
  const key = m[1] !== undefined ? m[1] : m[3];
  const brackets = m[1] !== undefined ? m[2] : m[4];
  const conditions = [...brackets.matchAll(/\[([^\]]*)\]/g)].map((g) => g[1]);
  return { key, conditional: brackets.length > 0, conditions, value };
}

/**
 * The one generated conditional identity form, and no other. Exactly CODE_SIGN_IDENTITY with
 * raw bracket content exactly sdk=iphoneos*: spaces around tokens, split tokens, tabs, a
 * nonbreaking space, a form feed, and a comment blanked to spaces inside the condition are all
 * other conditional watched keys and refuse. An escaped key never parses to this key, an
 * escaped condition is never that exact raw condition, and the
 * value must be plain and parseable: one quoted string with no backslash, no dollar, and no
 * control character, or one unquoted token of ordinary word characters. No dollar at all means
 * no build setting variable syntax in any spelling, parenthesized, braced, or bare, and a
 * dollar in a generated identity would refuse in the safe direction. An empty unquoted value,
 * an unquoted value holding spaces or punctuation this token does not allow, and any escape
 * refuse the form, so the conditional check then refuses the line. Location is judged where
 * the block is checked, never here, and a line in this form is removed only after that check
 * has proved its block eligible.
 */
function isGeneratedConditionalIdentity(k: SettingLine | null): boolean {
  if (!k || k.key !== "CODE_SIGN_IDENTITY") return false;
  if (k.conditions.length !== 1 || k.conditions[0] !== "sdk=iphoneos*") return false;
  if (k.value.includes("\\") || k.value.includes("$") || /[\u0000-\u001f\u007f-\u009f]/.test(k.value)) return false;
  return /^"[^"]*"$/.test(k.value) || /^[A-Za-z0-9_][A-Za-z0-9_.\-+]*$/.test(k.value);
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
    // An unparsed line inside the section may be blank, the begin marker, or part of a plain
    // root, ownership, or ordinary entry the whole plist parse places in a proof run,
    // because the markers are comments and only configuration blocks are forced into the
    // section. What it may not do is name XCBuildConfiguration or a watched key in comment
    // blanked code: a configuration the header scan cannot place, an isa line in a spelling
    // the pattern refuses, a stray watched setting, and a quoted watched or class word on
    // such a line all count here and fail the run, never survive quietly.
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
 * The sensitive key a direct line names only through an escape in its key, or null. The key
 * region alone is read, quoted or unquoted, so an ordinary quoted value holding a watched word
 * or an escape identifies nothing, while a quoted CODE backslash underscore SIGN_STYLE, an
 * escaped bundle key, name, base reference, dictionary, or isa key is the key it decodes to
 * and fails closed instead of surviving as some other word.
 */
function escapedSensitiveKey(line: string): string | null {
  const t = line.trimStart();
  let raw: string | null = null;
  if (t.startsWith('"')) {
    const m = /^"((?:[^"\\]|\\.)*)"\s*=/.exec(t);
    raw = m ? m[1] : null;
  } else {
    const m = /^([A-Za-z_\\][A-Za-z0-9_.\-\\]*(?:\[[^\]]*\])*)\s*=/.exec(t);
    raw = m ? m[1] : null;
  }
  if (raw === null || !raw.includes("\\")) return null;
  const base = decoded(raw).split("[")[0].trim();
  return WATCHED.has(base) || ["name", "baseConfigurationReference", "buildSettings", "isa"].includes(base)
    ? base
    : null;
}

/** Which bundle id the run requested, and whether the generated identity may still stand. */
interface CheckContext {
  bundleId: string;
  /**
   * True only before the edit, while the one recognized generated conditional identity may
   * still stand in an eligible block. Every later check, the readback included, runs with it
   * false, so no conditional watched key of any form may survive the edit.
   */
  allowGeneratedIdentity: boolean;
  /** Configuration ids proved project level from PBXProject ownership, when that proof was needed. */
  projectConfigIds?: ReadonlySet<string>;
}

/**
 * Every structural and watched key check for one block, run before the edit and again in full on
 * the edited text. Watched identity, switch, and signing lines stand only as direct, parseable,
 * unduplicated lines inside the dictionary, unconditioned apart from the one recognized
 * generated conditional identity before the edit in an eligible Debug or Release block;
 * outside or nested, otherwise conditional, duplicated, or unparseable, they refuse. Name and
 * the base configuration reference are direct outside lines only, so the same words as a build
 * setting inside identify and count nothing. A line this parser cannot place, bare prose and a
 * stray comment closer included, refuses.
 */
function checkBlock(block: ConfigBlock, check?: CheckContext): BlockShape {
  const shape = shapeOf(block);
  for (const i of [...shape.inside, ...shape.outside, ...shape.nested]) {
    const escaped = escapedSensitiveKey(block.codeLines[i]);
    if (escaped) {
      throw new Error(
        `configuration ${block.label} carries an escaped ${escaped} key this parser cannot parse; refusing to edit`,
      );
    }
  }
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
  // Location for the one generated form, read from the parsed dictionary and the direct name
  // line outside it. The name must stand as that explicit line: the header label is a comment,
  // so a block with no name line is an ambiguous location for this allowance however its
  // comment reads, and a generated configuration always carries its name. A duplicated or
  // escaped bundle id or name is refused by the checks after this loop whatever this read
  // says, an empty bundle id is a foreign bundle and never no bundle, no bundle without the
  // PBXProject ownership proof is no project level configuration at all, and no context at all
  // means nothing is eligible.
  const blockName = readSetting(linesAt(block, shape.outside), "name");
  const blockBundle = readSetting(linesAt(block, shape.inside), "PRODUCT_BUNDLE_IDENTIFIER");
  const eligible =
    check !== undefined &&
    check.allowGeneratedIdentity &&
    (blockName === "Debug" || blockName === "Release") &&
    (blockBundle === check.bundleId ||
      (blockBundle === null && (check.projectConfigIds?.has(block.id) ?? false)));
  let generatedIdentities = 0;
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
      if (!(eligible && isGeneratedConditionalIdentity(k))) {
        throw new Error(
          `configuration ${block.label} carries a conditional ${GUARDED.has(k.key) ? "signing key" : "identity or signing switch key"} ${k.key}[...] that is not the one generated sdk=iphoneos* identity in an eligible Debug or Release app or project level configuration; refusing to edit`,
        );
      }
      generatedIdentities += 1;
      if (generatedIdentities > 1) {
        throw new Error(
          `configuration ${block.label} has the generated conditional CODE_SIGN_IDENTITY[sdk=iphoneos*] more than once; refusing to guess which one wins`,
        );
      }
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
  allowGeneratedIdentity = false,
  projectConfigIds?: ReadonlySet<string>,
): { shapes: Map<ConfigBlock, BlockShape>; app: ConfigBlock[] } {
  const shapes = new Map(
    blocks.map((block) => [block, checkBlock(block, { bundleId, allowGeneratedIdentity, projectConfigIds })]),
  );
  const inside = (b: ConfigBlock) => linesAt(b, shapes.get(b)!.inside);
  const outside = (b: ConfigBlock) => linesAt(b, shapes.get(b)!.outside);
  const app = blocks.filter((b) => readSetting(inside(b), "PRODUCT_BUNDLE_IDENTIFIER") === bundleId);
  if (app.length === 0) throw new Error(`no build configuration carries ${bundleId}`);
  // In a proof run the explicit name lines the proof validated are the only names, never
  // the header comment. Without a proof nothing here claims ownership, and the older
  // bundle only identification keeps its header label fallback for a block with no name line.
  const names = app
    .map((b) => readSetting(outside(b), "name") ?? (projectConfigIds ? "" : b.label))
    .sort();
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
 * Project level ownership, proved from the whole pbxproj, only when a no bundle Debug or
 * Release block carries the one generated conditional identity and that allowance is needed.
 * No bundle alone proves nothing: a test shaped block with TEST_HOST, a SKIP_INSTALL block,
 * and three stray no bundle Debug blocks are all no bundle.
 *
 * Repair12 replaces the repair11 line scan, which both blind audits showed could be walked
 * past: it blanked quoted strings, read only two tab multiline objects, and never read the
 * XCBuildConfiguration section at all, so quoted, escaped, compact, space indented, nested,
 * stray, duplicated, and in section ownership stood invisible to repair11 beside the one parsed proof.
 * Sections in a pbxproj are only comments, so no section can hide an object here. When the
 * proof is needed the whole comment blanked file is parsed as the old style plist it is,
 * every dictionary, list, key, and string, with old style plist escapes decoded for every
 * key and string and a key stated twice in any one dictionary refused in any spelling. Any
 * text that parse cannot place, trailing text and spaced data included, fails closed.
 * Quoted strings are read in context here, never blanked: a shell script value, a product
 * type, a URL, and a note naming PBXProject, XCConfigurationList, rootObject, targets, or
 * buildConfigurationList stay ordinary values, while the same words as a key or as an isa
 * value are structure and are judged as structure, the stated scan exceptions aside, in the safe
 * direction: XCBuildConfiguration in decoded comment blanked code on any line but a parsed configuration
 * block isa line refuses, a line inside the configuration section but outside a parsed block
 * naming a watched key refuses, and spaced old style plist data refuses in the whole parse. Only
 * configuration blocks are forced into the one section. Section markers are comments, so in a
 * proof run a plain top level rootObject, or a plain PBXProject, native, aggregate, or legacy
 * target, XCConfigurationList, or ordinary object standing between those markers as a direct
 * entry where the whole plist places it, is judged under the same graph and line rules as the
 * same entry elsewhere, the scan exceptions just stated aside; its section position alone
 * neither hides it nor refuses it, and no unambiguous placement is false failed for standing
 * there. A duplicate, sharing, compact, quoted, escaped, conditional, nested, or stray ownership
 * object or key between the markers is still an object or key in code and fails under those same
 * rules. Comments are already blanked, so a commented object is no object and supplies no proof.
 *
 * Repair13 closes the two links both repair12 audits executed and the ownership probes
 * beside them. Repair12 never read rootObject, so its one PBXProject could be an orphan
 * while the file named a target, a group, a list, a configuration, a missing id, or nothing
 * as its root, and it protected only the project list against sharing, so two targets could
 * share the app list or any other list and the signed configurations were then not the app
 * target alone. An unowned app configuration, an unreferenced list, a project with no
 * targets, and a target absent from the project targets list were accepted probes in the
 * same graph. All of those are closed below, because a realistic generated project allows
 * it: one plain root, each list named by one buildConfigurationList, each configuration owned once, and the
 * targets list naming exactly its targets.
 *
 * Every entry of the one objects dictionary must then be an object this parser can place: a
 * plain unquoted unescaped 24 hex id, stated once, holding a dictionary with exactly one
 * plain isa key and plain isa value. Compact build files and file references, groups, shell
 * script phases, package references and product dependencies, and other realistic generated
 * objects read as the ordinary objects they are, and their ids still count, so a compact or
 * quoted object reusing a configuration, project, or list id is a duplicate, never invisible.
 * The isa, buildConfigurationList, buildConfigurations, and targets keys may stand only as
 * direct entries of an object, and rootObject only as a direct top level entry, so a
 * conditional or space padded spelling, a nested spelling inside attributes or classes, a
 * stray key in the objects dictionary or at the top, and a list item dictionary carrying one
 * each fail closed. buildConfigurationList stands only on the PBXProject or a native,
 * aggregate, or legacy target, buildConfigurations only on an XCConfigurationList, targets
 * only on the PBXProject, and the XCBuildConfiguration objects in the whole file must be
 * exactly the configuration blocks the section parser parsed, so no configuration hides
 * anywhere either.
 *
 * Ownership ids and keys must stand plain, unquoted and unescaped. Repair15 states the
 * indentation width repair14 audit B measured, the buildSettings closing included, instead of
 * false failing unambiguous placement or whitespace. Indentation restrictions are exactly these,
 * no wider than the parser. Every run: a configuration block header, exactly two tabs; its
 * closing, exactly two tabs and }; with nothing else on the comment blanked line, so trailing
 * whitespace or a trailing comment there refuses; and its one buildSettings closing, exactly
 * three tabs or two or more ordinary spaces and };, with optional trailing whitespace in the
 * comment blanked code, a complete trailing comment blanked to spaces included, so no
 * indentation, one space, nonbreaking spaces, two or four tabs, and tabs mixed with a space
 * there refuse. A proof run only, in addition: the rootObject line, one tab; the header and
 * object closing of an ownership object, meaning an object that is a PBXProject, an
 * XCConfigurationList, or a native, aggregate, or legacy target, or that carries a direct
 * buildConfigurationList, buildConfigurations, or targets entry, two tabs; that object's isa
 * line, three tabs; the buildConfigurationList line of the project and of each target, the
 * PBXProject targets opening, and each XCConfigurationList buildConfigurations opening, three
 * tabs. A configuration isa line, its buildSettings opening, and every other configuration body
 * line but the buildSettings closing, and a targets or buildConfigurations item line holding one
 * plain id alone and its list closing line, may carry any leading whitespace or none, spaces,
 * tabs, and a nonbreaking space included. No other line has an indentation restriction in this
 * parser, though its token, shape, scan, and graph rules still apply. A quoted, escaped, or
 * compact ownership id or key, and a restricted line above in any other indentation, fails
 * closed whether it is the only proof or stands beside a plain one, and a real generated shape
 * this refuses is parser shape to state with the real line in hand, not a bad project.
 *
 * Repair14 also proved the names, kept here, that make a list entry the Debug or the Release, the link
 * repair13 audit B executed: every configuration in every list carries exactly one explicit
 * nonempty direct name line outside its buildSettings, never its header comment, the value
 * unescaped in ordinary, unicode, and octal spelling alike and free of C0, delete, C1, and invisible format
 * characters and of surrounding whitespace, a quoted plain name and the same name unquoted
 * read as one name, and names unique within each list. A second no bundle, foreign, or
 * TEST_HOST Debug or Release in the app list, a duplicate in a package or the project list,
 * an unnamed or empty named configuration anywhere, and an app configuration named by
 * comment alone each fail closed. The app Debug and Release are taken from those explicit
 * lines alone in a proof run, the readback included. A uniquely named extra configuration,
 * a Beta included, a list with no Release, and lists that do not mirror each other are not
 * refused.
 *
 * The proof then is exactly one PBXProject named by that rootObject, its one
 * buildConfigurationList reference, every XCConfigurationList named by exactly one
 * buildConfigurationList, the project's or one target's, and no list shared that way (an
 * arbitrary or dependency reference to a list id is outside that count), every target
 * carrying its own list, every list whole, every configuration owned exactly once with none
 * unowned or unanswered and named as above, the app Debug and Release in the same list under
 * exactly one PBXNativeTarget, the project targets list naming exactly the native,
 * aggregate, and legacy target objects with no duplicate, unanswered, or non target id, and
 * a project configuration carrying a bundle id refused. That is the whole claim: mainGroup,
 * phases, file references, dependencies, arbitrary references to a list id, package
 * references beyond their objects counting, productType, target names and product
 * references, configuration mirroring across lists, defaultConfigurationName, archive and
 * object versions, extra top level keys, and an unknown ordinary isa are not proved here. A project needing no no bundle
 * conditional never runs this, so an ordinary project without these objects in a fixture is
 * not made to fail for lacking a proof nothing asked for.
 */
function provedProjectConfigIds(
  wholeCode: string,
  blocks: ConfigBlock[],
  bundleId: string,
): ReadonlySet<string> | undefined {
  const shapes = new Map(blocks.map((block) => [block, shapeOf(block)]));
  const needed = blocks.some((block) => {
    const shape = shapes.get(block)!;
    const name = readSetting(linesAt(block, shape.outside), "name");
    return (
      (name === "Debug" || name === "Release") &&
      readSetting(linesAt(block, shape.inside), "PRODUCT_BUNDLE_IDENTIFIER") === null &&
      shape.inside.some((i) => isGeneratedConditionalIdentity(keyOf(block.codeLines[i])))
    );
  });
  if (!needed) return undefined;
  function fail(why: string): never {
    throw new Error(
      `a no bundle conditional CODE_SIGN_IDENTITY needs project level ownership this parser cannot prove: ${why}; refusing to edit`,
    );
  }

  // The whole file as an old style plist. Strings keep their raw spelling, their decoded
  // value, whether they were quoted, and their line, so context and shape can both be judged
  // after the parse instead of guessed from a line scan.
  interface PStr { kind: "string"; value: string; raw: string; quoted: boolean; line: number }
  interface PEntry { key: PStr; value: PNode }
  type PNode =
    | PStr
    | { kind: "dict"; entries: PEntry[]; line: number; endLine: number }
    | { kind: "list"; items: PNode[]; line: number; endLine: number };
  const src = wholeCode;
  const codeLines = src.split("\n");
  const lineStarts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === "\n") lineStarts.push(i + 1);
  const lineOf = (at: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  let pos = 0;
  const skip = () => {
    while (pos < src.length && /\s/.test(src[pos])) pos += 1;
  };
  const expect = (ch: string) => {
    skip();
    if (src[pos] !== ch) fail(`the project file holds text this parser cannot place at line ${lineOf(pos) + 1}`);
    pos += 1;
  };
  function parseString(): PStr {
    skip();
    const from = pos;
    if (src[pos] === '"') {
      pos += 1;
      while (pos < src.length && src[pos] !== '"') pos += src[pos] === "\\" ? 2 : 1;
      if (pos >= src.length) fail("the project file holds an unterminated quoted string");
      const raw = src.slice(from + 1, pos);
      pos += 1;
      return { kind: "string", value: decoded(raw), raw, quoted: true, line: lineOf(from) };
    }
    // One unquoted atom. A bracket condition rides with its key, a dollar variable with its
    // parentheses or braces, and an escape with the character it escapes, so an unquoted
    // conditional key and an unquoted search path read whole. Anything else ends at the
    // punctuation that ends it in the format.
    while (pos < src.length) {
      const ch = src[pos];
      if (ch === "[") {
        const end = src.indexOf("]", pos);
        if (end < 0 || src.slice(pos, end).includes("\n")) fail("the project file holds an unterminated bracket condition");
        pos = end + 1;
      } else if (ch === "$" && (src[pos + 1] === "(" || src[pos + 1] === "{")) {
        const open = src[pos + 1];
        const close = open === "(" ? ")" : "}";
        let depth = 0;
        pos += 1;
        for (; pos < src.length; pos++) {
          if (src[pos] === open) depth += 1;
          if (src[pos] === close && (depth -= 1) === 0) {
            pos += 1;
            break;
          }
        }
        if (depth !== 0) fail("the project file holds an unterminated build setting variable");
      } else if (ch === "\\") pos += 2;
      else if (/\s/.test(ch) || ';,{}()="'.includes(ch)) break;
      else pos += 1;
    }
    if (pos === from) fail(`the project file holds text this parser cannot place at line ${lineOf(pos) + 1}`);
    const raw = src.slice(from, pos);
    return { kind: "string", value: decoded(raw), raw, quoted: false, line: lineOf(from) };
  }
  function parseValue(): PNode {
    skip();
    const from = pos;
    if (src[pos] === "{") {
      pos += 1;
      const entries: PEntry[] = [];
      const seen = new Set<string>();
      for (;;) {
        skip();
        if (src[pos] === "}") {
          const endLine = lineOf(pos);
          pos += 1;
          return { kind: "dict", entries, line: lineOf(from), endLine };
        }
        if (pos >= src.length) fail("the project file holds an unterminated dictionary");
        const key = parseString();
        if (seen.has(key.value)) fail(`the key ${key.value} appears more than once in one dictionary, in any spelling`);
        seen.add(key.value);
        expect("=");
        const value = parseValue();
        expect(";");
        entries.push({ key, value });
      }
    }
    if (src[pos] === "(") {
      pos += 1;
      const items: PNode[] = [];
      for (;;) {
        skip();
        if (src[pos] === ")") {
          const endLine = lineOf(pos);
          pos += 1;
          return { kind: "list", items, line: lineOf(from), endLine };
        }
        if (pos >= src.length) fail("the project file holds an unterminated list");
        items.push(parseValue());
        skip();
        if (src[pos] === ",") pos += 1;
        else if (src[pos] !== ")") fail(`the project file holds a list line this parser cannot place at line ${lineOf(pos) + 1}`);
      }
    }
    return parseString();
  }
  const top = parseValue();
  skip();
  if (pos < src.length) fail("the project file holds trailing text this parser cannot place");
  if (top.kind !== "dict") fail("the project file is not one dictionary");
  const plain = (s: PStr): boolean => !s.quoted && !s.raw.includes("\\");
  const plainId = (s: PStr): boolean => plain(s) && /^[0-9A-Fa-f]{24}$/.test(s.value);
  const objectsEntry = top.entries.find((e) => e.key.value === "objects");
  if (!objectsEntry || !plain(objectsEntry.key) || objectsEntry.value.kind !== "dict") {
    fail("the project file holds no plain objects dictionary");
  }
  const objectEntries = objectsEntry.value.entries;

  // Structure keys in context, wherever they stand in the whole file. The isa and ownership
  // keys are structure only as direct entries of an object and rootObject only as a direct
  // top level entry; the same words inside a quoted value never reach this walk as keys at
  // all, and a conditional, space padded, nested, stray, or misplaced key refuses. A key
  // twice in any one dictionary already refused in the parse, in any spelling, so a
  // duplicated rootObject or targets key can stand nowhere either.
  const direct = new Set<PEntry>(
    objectEntries.flatMap((e) => (e.value.kind === "dict" ? e.value.entries : [])),
  );
  const topLevel = new Set<PEntry>(top.entries);
  const walk = (node: PNode): void => {
    if (node.kind === "list") node.items.forEach(walk);
    if (node.kind !== "dict") return;
    for (const entry of node.entries) {
      const base = entry.key.value.trim().split("[")[0].trim();
      if (
        ["isa", "buildConfigurationList", "buildConfigurations", "targets"].includes(base) &&
        (entry.key.value !== base || !direct.has(entry))
      ) {
        fail(`a ${base} key stands conditional, nested, or stray, not as a direct entry of an object`);
      }
      if (base === "rootObject" && (entry.key.value !== base || !topLevel.has(entry))) {
        fail("a rootObject key stands conditional, nested, or stray, not as a direct top level entry");
      }
      walk(entry.value);
    }
  };
  walk(top);

  interface Obj {
    id: string;
    isa: string;
    entries: Map<string, PEntry>;
    dict: Extract<PNode, { kind: "dict" }>;
  }
  const objects: Obj[] = [];
  for (const entry of objectEntries) {
    if (!plainId(entry.key)) {
      fail(`an object id is quoted, escaped, or no plain 24 hex id: ${JSON.stringify(entry.key.value)}`);
    }
    if (entry.value.kind !== "dict") fail(`object ${entry.key.value} holds no dictionary this parser can place`);
    const entries = new Map(entry.value.entries.map((e) => [e.key.value, e]));
    const isa = entries.get("isa");
    if (!isa || !plain(isa.key) || isa.value.kind !== "string" || !plain(isa.value)) {
      fail(`object ${entry.key.value} holds no one plain isa key and plain isa value, a quoted or escaped spelling included`);
    }
    objects.push({ id: entry.key.value, isa: isa.value.value, entries, dict: entry.value });
  }
  const byObjectId = new Map(objects.map((o) => [o.id, o]));
  // No configuration hides anywhere in the file: the configuration objects the whole parse
  // found are exactly the blocks the section parser parsed and will edit.
  const configIds = objects.filter((o) => o.isa === "XCBuildConfiguration").map((o) => o.id).sort();
  if (configIds.join() !== blocks.map((b) => b.id).sort().join()) {
    fail("the XCBuildConfiguration objects in the whole file are not exactly the parsed configuration blocks");
  }

  // The tab required header, object closing, and isa lines for every object ownership
  // touches, so a quoted, escaped,
  // compact spelling, or a tab required line in other indentation, fails closed beside a
  // plain proof as surely as alone. List items and list closings are not tab required lines.
  const canonical = (o: Obj): void => {
    if (!new RegExp(`^\\t\\t${o.id}\\s+=\\s*\\{\\s*$`).test(codeLines[o.dict.line])) {
      fail(`ownership object ${o.id} is compact, space indented, or no plain multiline generated object`);
    }
    if (!/^\t\t\};\s*$/.test(codeLines[o.dict.endLine])) {
      fail(`ownership object ${o.id} does not close as a plain multiline generated object`);
    }
    const isa = o.entries.get("isa")!;
    if (!new RegExp(`^\\t\\t\\tisa\\s*=\\s*${o.isa}\\s*;\\s*$`).test(codeLines[isa.key.line])) {
      fail(`ownership object ${o.id} carries no plain direct isa line`);
    }
  };
  // The target classes a realistic generated project carries a configuration list on. A
  // package product dependency, a target dependency, and a container or reference proxy are
  // ordinary objects with no list of their own and stand in no targets list.
  const TARGET_ISAS = ["PBXNativeTarget", "PBXAggregateTarget", "PBXLegacyTarget"];
  const refs = new Map<Obj, string>();
  for (const o of objects) {
    const ref = o.entries.get("buildConfigurationList");
    const contents = o.entries.get("buildConfigurations");
    const named = o.entries.get("targets");
    if (
      o.isa === "PBXProject" || o.isa === "XCConfigurationList" || TARGET_ISAS.includes(o.isa) ||
      ref || contents || named
    ) canonical(o);
    if (ref) {
      if (o.isa !== "PBXProject" && !TARGET_ISAS.includes(o.isa)) {
        fail(`object ${o.id} names buildConfigurationList and is no project or target`);
      }
      if (!plain(ref.key) || ref.value.kind !== "string" || !plainId(ref.value)) {
        fail(`object ${o.id} carries a buildConfigurationList that is quoted, escaped, or no plain id`);
      }
      if (!new RegExp(`^\\t\\t\\tbuildConfigurationList\\s*=\\s*${ref.value.value}\\s*;\\s*$`).test(codeLines[ref.key.line])) {
        fail(`object ${o.id} carries no plain direct buildConfigurationList line`);
      }
      if (byObjectId.get(ref.value.value)?.isa !== "XCConfigurationList") {
        fail(`buildConfigurationList ${ref.value.value} is answered by no XCConfigurationList`);
      }
      refs.set(o, ref.value.value);
    }
    if (contents && o.isa !== "XCConfigurationList") {
      fail(`object ${o.id} names buildConfigurations and is no configuration list`);
    }
    if (named && o.isa !== "PBXProject") {
      fail(`object ${o.id} names targets and is no PBXProject`);
    }
  }
  const projects = objects.filter((o) => o.isa === "PBXProject");
  if (projects.length !== 1) fail(`the project holds ${projects.length} PBXProject objects, not exactly one`);
  const project = projects[0];

  // The file's own statement of which object is the project. Exactly one plain top level
  // rootObject, the one tab line Xcode writes with its comment already blanked, holding one
  // plain 24 hex id, and that id is the one PBXProject above, letter for letter. Missing,
  // a target, a group, a list, a configuration, a nonexistent or short id, a quoted or
  // escaped key or value, a list, and a dictionary each refuse here; a duplicated,
  // conditional, nested, or stray rootObject refused in the parse and the walk above.
  const roots = top.entries.filter((e) => e.key.value === "rootObject");
  if (roots.length !== 1) fail(`the project file holds ${roots.length} top level rootObject entries, not exactly one`);
  const root = roots[0];
  if (!plain(root.key) || root.value.kind !== "string" || !plainId(root.value)) {
    fail("the rootObject is quoted, escaped, a list, a dictionary, or no plain 24 hex id");
  }
  if (!new RegExp(`^\\trootObject\\s*=\\s*${root.value.value}\\s*;\\s*$`).test(codeLines[root.key.line])) {
    fail("the rootObject stands in no plain one tab generated line");
  }
  if (root.value.value !== project.id) {
    fail(`the rootObject names ${root.value.value}, not the one PBXProject ${project.id}`);
  }

  const lists = objects.filter((o) => o.isa === "XCConfigurationList");
  if (lists.length === 0) fail("the project holds no XCConfigurationList object");
  const projectListId = refs.get(project);
  if (!projectListId) fail("the PBXProject carries no buildConfigurationList");
  // No list shared and none unreferenced, the project list in the same rule as every other:
  // the project and each target carry exactly one reference, already proved answered by a
  // list, and each list is named by exactly one buildConfigurationList (arbitrary
  // references to a list id are outside that count), so two targets on the app list, a native
  // and an aggregate on one list, a shared package list, a target with no list, and an
  // unreferenced extra list each fail closed.
  const targets = objects.filter((o) => TARGET_ISAS.includes(o.isa));
  for (const o of targets) {
    if (!refs.has(o)) fail(`target ${o.id} carries no buildConfigurationList`);
  }
  const listOwner = new Map<string, Obj>();
  for (const [o, id] of refs) {
    if (listOwner.has(id)) fail(`configuration list ${id} is referenced by more than one object`);
    listOwner.set(id, o);
  }
  for (const o of lists) {
    if (!listOwner.has(o.id)) fail(`configuration list ${o.id} is referenced by no project or target`);
  }

  // The project targets list, under the same rule as a configuration list: a three tab
  // opening, then item and list closing lines in any leading whitespace or none,
  // one plain multiline list of plain ids one to a line, no id twice, every id answered by a
  // native, aggregate, or legacy target, and every such target object named, so a project
  // with no targets, an empty, compact, quoted, or escaped list, a group, list, project, or
  // missing id in it, and a target absent from it each fail closed.
  const named = project.entries.get("targets");
  if (!named || !plain(named.key) || named.value.kind !== "list") {
    fail("the PBXProject does not hold exactly one plain targets list, a quoted or escaped spelling included");
  }
  if (!/^\t\t\ttargets\s*=\s*\(\s*$/.test(codeLines[named.key.line])) {
    fail("the PBXProject carries no plain multiline targets opening");
  }
  if (!/^\s*\);\s*$/.test(codeLines[named.value.endLine]) || named.value.items.length === 0) {
    fail("the PBXProject targets list is compact, unterminated, or empty");
  }
  const targetIds: string[] = [];
  for (const item of named.value.items) {
    if (item.kind !== "string" || !plainId(item) || !new RegExp(`^\\s*${item.value}\\s*,\\s*$`).test(codeLines[item.line])) {
      fail("the PBXProject targets list carries a line this parser cannot place, a quoted, escaped, or compact id included");
    }
    if (targetIds.includes(item.value)) fail(`target ${item.value} is named more than once in the project targets list`);
    if (!TARGET_ISAS.includes(byObjectId.get(item.value)?.isa ?? "")) {
      fail(`the project targets list names ${item.value}, which no native, aggregate, or legacy target answers`);
    }
    targetIds.push(item.value);
  }
  for (const o of targets) {
    if (!targetIds.includes(o.id)) fail(`target ${o.id} stands absent from the project targets list`);
  }

  // Every configuration list whole: one plain buildConfigurations list of plain ids one to a
  // line, no id twice, no id in two lists, and every id answered by a parsed configuration.
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const owned = new Map<string, string>();
  let projectIds: string[] = [];
  const listIds = new Map<string, string[]>();
  for (const o of lists) {
    const contents = o.entries.get("buildConfigurations");
    if (!contents || !plain(contents.key) || contents.value.kind !== "list") {
      fail(`configuration list ${o.id} does not hold exactly one plain buildConfigurations list, a quoted or escaped spelling included`);
    }
    if (!/^\t\t\tbuildConfigurations\s*=\s*\(\s*$/.test(codeLines[contents.key.line])) {
      fail(`configuration list ${o.id} carries no plain multiline buildConfigurations opening`);
    }
    if (!/^\s*\);\s*$/.test(codeLines[contents.value.endLine]) || contents.value.items.length === 0) {
      fail(`configuration list ${o.id} is compact, unterminated, or empty`);
    }
    const ids: string[] = [];
    for (const item of contents.value.items) {
      if (item.kind !== "string" || !plainId(item) || !new RegExp(`^\\s*${item.value}\\s*,\\s*$`).test(codeLines[item.line])) {
        fail(`configuration list ${o.id} carries a line this parser cannot place, a quoted, escaped, or compact id included`);
      }
      ids.push(item.value);
    }
    for (const id of ids) {
      if (owned.has(id)) fail(`configuration ${id} is owned more than once`);
      if (!byId.has(id)) fail(`configuration list ${o.id} names ${id}, which no parsed configuration answers`);
      owned.set(id, o.id);
    }
    listIds.set(o.id, ids);
    if (o.id === projectListId) projectIds = ids;
  }
  // Every configuration owned, not only every listed id answered: an app configuration in no
  // list, a stray no bundle block, and an orphan package or test configuration each refuse.
  for (const block of blocks) {
    if (!owned.has(block.id)) fail(`configuration ${block.id} is owned by no configuration list`);
  }
  // The names that make a list entry the Debug or the Release, every list, not the project
  // list raw alone. Exactly one direct name line outside the buildSettings dictionary, in
  // any key spelling this parser can see, so a conditional, space padded, or escaped name
  // key counts here and then refuses instead of standing invisible, and the header comment
  // is no name at all. The value is one nonempty plain name: no escape in ordinary, unicode,
  // or octal spelling, so no escaped spelling can duplicate Debug unseen, no C0, delete, C1,
  // or invisible format character, no surrounding whitespace, and no list, dictionary, data,
  // or bare prose. A quoted plain name and the same name unquoted are the same name, and
  // names are unique within each list, so a second no bundle, foreign, or TEST_HOST Debug
  // or Release in the app list, a duplicate package or project name, and an unnamed or
  // empty named configuration anywhere each fail closed. A name build setting inside the
  // dictionary identifies nothing, exactly as in the block checks.
  const explicitName = (block: ConfigBlock): string => {
    const shape = shapes.get(block)!;
    const found = shape.outside.filter((i) => {
      const code = block.codeLines[i];
      const key = directKey(code);
      return escapedSensitiveKey(code) === "name" ||
        (key !== null && key.trim().split("[")[0].trim() === "name");
    });
    if (found.length !== 1) {
      fail(`configuration ${block.id} carries ${found.length} explicit direct name lines, not exactly one, and its header comment is no name`);
    }
    const k = keyOf(block.codeLines[found[0]]);
    if (!k || k.key !== "name" || k.conditional) {
      fail(`configuration ${block.id} carries a name line this parser cannot place, a conditional, space padded, or escaped key included`);
    }
    if (k.value.includes("\\") || /[\u0000-\u001f\u007f-\u009f\p{Cf}]/u.test(k.value)) {
      fail(`configuration ${block.id} carries an escaped or control character name value; refusing to compare it raw`);
    }
    const name = /^"[^"]*"$/.test(k.value)
      ? k.value.slice(1, -1)
      : /^[A-Za-z0-9_][A-Za-z0-9_.\-+]*$/.test(k.value) ? k.value : null;
    if (!name || name !== name.trim()) {
      fail(`configuration ${block.id} carries no one nonempty plain configuration name`);
    }
    return name;
  };
  const configNames = new Map<string, string>();
  for (const o of lists) {
    const seen = new Set<string>();
    for (const id of listIds.get(o.id)!) {
      const name = explicitName(byId.get(id)!);
      if (seen.has(name)) fail(`configuration list ${o.id} holds more than one ${name} configuration`);
      seen.add(name);
      configNames.set(id, name);
    }
  }
  // The signed configurations are one native target's alone: exactly the app Debug and
  // Release the block checks will identify by bundle id, in the same list, and that list
  // named, by exactly one buildConfigurationList as proved above, by a PBXNativeTarget the
  // targets list names.
  // An app split across two lists, an app list under the project, an aggregate, or a legacy
  // target, and a third app configuration each fail closed before any edit.
  const appBlocks = blocks.filter(
    (b) => readSetting(linesAt(b, shapes.get(b)!.inside), "PRODUCT_BUNDLE_IDENTIFIER") === bundleId,
  );
  const appNames = appBlocks.map((b) => configNames.get(b.id)!).sort();
  if (appBlocks.length !== 2 || appNames[0] !== "Debug" || appNames[1] !== "Release") {
    fail(`the app configurations are not exactly one Debug and one Release (found ${appBlocks.length}: ${appNames.join(", ")})`);
  }
  const appListId = owned.get(appBlocks[0].id)!;
  if (owned.get(appBlocks[1].id) !== appListId) {
    fail("the app Debug and Release configurations stand in no one configuration list");
  }
  const appTarget = listOwner.get(appListId)!;
  if (appTarget.isa !== "PBXNativeTarget" || !targetIds.includes(appTarget.id)) {
    fail("the app configuration list is owned by no PBXNativeTarget named in the project targets list");
  }
  for (const id of projectIds) {
    const block = byId.get(id)!;
    if (readSetting(linesAt(block, shapes.get(block)!.inside), "PRODUCT_BUNDLE_IDENTIFIER") !== null) {
      fail(`project configuration ${id} carries a bundle id`);
    }
  }
  return new Set(projectIds);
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

/**
 * Drop direct dictionary lines a filter refuses, keeping every parallel array in step. The
 * full block check runs first in the context given, and every dropped line must stand in plain
 * code, so removing the generated conditional identity can no more break comment or quote
 * structure open than removing any other line can.
 */
function dropCodeLines(block: ConfigBlock, drop: (code: string) => boolean, check?: CheckContext): number {
  const shape = checkBlock(block, check);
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
  if (/["\\;{}$`]/.test(value) || /[\u0000-\u001f\u007f-\u009f]/.test(value) || /\/\*|\*\/|\/\//.test(value)) {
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
  /**
   * How many recognized generated conditional identity lines were removed, counted across
   * every block. Each was the one direct CODE_SIGN_IDENTITY[sdk=iphoneos*] form in an eligible
   * Debug or Release app or project level configuration, removed before any plain signing key
   * was written or cleared. Every other conditional watched key throws before this is reached.
   */
  generatedConditionalIdentityCleared: number;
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
  // watched lines direct inside it only, no conditional watched key apart from the one
  // recognized generated identity in an eligible block, no duplicate guarded key, and no line
  // this parser cannot place. Identity and switches come from the dictionary, names from outside
  // it. Nothing here is filtered away quietly. The one plain legacy line a block may carry and
  // the one generated conditional identity an eligible block may carry are cleared and counted
  // below, which are their stated dispositions, not fail closed claims.
  const projectConfigIds = provedProjectConfigIds(codeText, parsed.blocks, opts.bundleId);
  const before = checkedBlocks(parsed.blocks, opts.bundleId, true, projectConfigIds);
  const app = before.app;
  const baseConfigurationReferences = parsed.blocks.reduce(
    (n, block) => n + countSetting(linesAt(block, before.shapes.get(block)!.outside), "baseConfigurationReference"),
    0,
  );
  const signed: { id: string; name: string }[] = [];
  const cleared: { id: string; name: string }[] = [];
  let legacyCleared = 0;
  let generatedConditionalIdentityCleared = 0;
  for (const block of parsed.blocks) {
    const name = readSetting(linesAt(block, before.shapes.get(block)!.outside), "name") ?? block.label;
    // The generated conditional identity would compete with the plain manual identity, so the
    // one recognized line the checks above proved eligible is removed first, before any plain
    // signing key is written or cleared, and counted. This is the only drop that runs with the
    // generated form still allowed; every check after it runs strict, so a conditional watched
    // key left standing by any mistake here refuses at the next check instead of shipping.
    generatedConditionalIdentityCleared += dropCodeLines(
      block,
      (code) => isGeneratedConditionalIdentity(keyOf(code)),
      { bundleId: opts.bundleId, allowGeneratedIdentity: true, projectConfigIds },
    );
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
  const rechecked = checkedBlocks(after.blocks, opts.bundleId, false, projectConfigIds);
  if (rechecked.app.map((b) => b.id).join() !== app.map((b) => b.id).join()) {
    throw new Error("the edited project does not identify the same app configurations");
  }
  // Explicitly, on top of the strict rerun above: no conditional watched key survives anywhere
  // in any block, the generated form included, and no legacy profile line survives in any
  // spelling this parser reads. A conditional ordinary key such as an excluded architectures
  // line is no watched key and stays ordinary.
  for (const block of after.blocks) {
    for (const code of block.codeLines) {
      const k = keyOf(code);
      if (k && WATCHED.has(k.key) && k.conditional) {
        throw new Error(`configuration ${block.label} still carries a conditional ${k.key}[...] after the edit`);
      }
      if (k && (LEGACY_SIGNING_KEYS as readonly string[]).includes(k.key)) {
        throw new Error(`configuration ${block.label} still carries the old ${k.key} after the edit`);
      }
      const escaped = escapedSensitiveKey(code);
      if (escaped) throw new Error(`configuration ${block.label} still carries an escaped ${escaped} key after the edit`);
    }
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

  return { text, signed, cleared, legacyCleared, generatedConditionalIdentityCleared, baseConfigurationReferences };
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
    `generated conditional identity disposition: the one direct CODE_SIGN_IDENTITY[sdk=iphoneos*] line with a plain value in an eligible Debug or Release app or project level configuration is removed before any plain signing key is written or cleared and counted here, ${result.generatedConditionalIdentityCleared} removed in this run. Raw bracket content is exactly sdk=iphoneos*, with no whitespace or comment normalization, the plain value carries no escape, dollar, or C0, delete, or C1 control, and a no bundle block is project level only when the whole file, parsed as an old style plist with every object in the one objects dictionary accounted for, sections included, keys and isa values judged in context and ordinary quoted values left ordinary, the stated scan exceptions aside: XCBuildConfiguration in decoded comment blanked code on any line but a parsed configuration block isa line refuses, a line inside the configuration section but outside a parsed block naming a watched key refuses, and spaced old style plist data refuses in the whole parse, names the one PBXProject in its one plain top level rootObject and the one PBXProject buildConfigurationList resolves to the XCConfigurationList naming it, every configuration list named by exactly one buildConfigurationList, the project's or one native, aggregate, or legacy target's, every configuration owned exactly once and carrying exactly one explicit nonempty direct name line, never its header comment, the value unescaped and free of C0, delete, C1, and invisible format characters and of surrounding whitespace, quoted plain and unquoted spellings read as the same name and names unique within each list, the app Debug and Release read from those explicit lines in the same list under exactly one PBXNativeTarget, and the project plain targets list naming exactly the target objects. Only configuration blocks are forced into the one section. Section markers are comments, so in a proof run a plain top level rootObject, or a plain PBXProject, native, aggregate, or legacy target, XCConfigurationList, or ordinary object standing between those markers as a direct entry where the whole plist places it, is judged under the same graph and line rules as the same entry elsewhere, the scan exceptions just stated aside; its section position alone neither hides it nor refuses it, and no unambiguous placement is false failed for standing there. A duplicate, sharing, compact, quoted, escaped, conditional, nested, or stray ownership object or key between the markers is still an object or key in code and fails under those same rules. In code, missing, duplicate, ambiguous, unparseable, quoted or escaped ids and ownership keys, or compact, conditional, nested, stray, shared, unowned, unreferenced, or mismatched root, target, list, or configuration ownership that breaks the graph or line rules above therefore fails closed whether it stands alone or beside a plain proof, between the configuration markers or elsewhere. Commented text is no object and supplies no proof. Indentation restrictions are exactly these, no wider than the parser. Every run: a configuration block header, exactly two tabs; its closing, exactly two tabs and }; with nothing else on the comment blanked line, so trailing whitespace or a trailing comment there refuses; and its one buildSettings closing, exactly three tabs or two or more ordinary spaces and };, with optional trailing whitespace in the comment blanked code, a complete trailing comment blanked to spaces included, so no indentation, one space, nonbreaking spaces, two or four tabs, and tabs mixed with a space there refuse. A proof run only, in addition: the rootObject line, one tab; the header and object closing of an ownership object, meaning an object that is a PBXProject, an XCConfigurationList, or a native, aggregate, or legacy target, or that carries a direct buildConfigurationList, buildConfigurations, or targets entry, two tabs; that object's isa line, three tabs; the buildConfigurationList line of the project and of each target, the PBXProject targets opening, and each XCConfigurationList buildConfigurations opening, three tabs. A configuration isa line, its buildSettings opening, and every other configuration body line but the buildSettings closing, and a targets or buildConfigurations item line holding one plain id alone and its list closing line, may carry any leading whitespace or none, spaces, tabs, and a nonbreaking space included. No other line has an indentation restriction in this parser, though its token, shape, scan, and graph rules still apply. A uniquely named extra configuration and lists that do not mirror each other are not refused. MainGroup, phases, file references, dependencies, arbitrary references to a list id, productType, target names and product references, configuration mirroring across lists, defaultConfigurationName, archive and object versions, extra top level keys, and an unknown ordinary isa are not proved by that graph. Every other conditional watched key, and that form duplicated, escaped in any old style plist spelling, carrying a variable value, or in a foreign, strangely named, test shaped, stray, or unproved configuration, fails closed before any edit. No conditional watched key or escaped watched key survives the readback. A project level plain signing switch set to NO is preexisting switch scope outside the app switch check and is not claimed cleared.`,
    "buildSettings: exactly one parsed dictionary per configuration. Identity, switches, and signing keys stand only as direct lines inside it, and the full checks were rerun on the edited text with no conditional allowance, conditional, duplicate, unparseable, and unplaceable lines included. No edit removes comment structure.",
    `base configuration files: UNREAD. ${result.baseConfigurationReferences} baseConfigurationReference line(s) seen and counted; no xcconfig was opened, so a signing key inside one is outside this parser and stays a named residual.`,
    "residual: the December 14, 2026 real run proved a Debug configuration carried a conditional CODE_SIGN_IDENTITY and failed closed with no IPA. The rest of the real prebuild project, Pods project, package graph, and xcconfig shapes are not proved by fixtures, and no IPA, archive, codesign, simulator, phone, printer, purchase, restore, or review is proved here.",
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
