// Asserts that the built app is iPhone only, from its UIDeviceFamily array.
//
// Usage:
//   npx tsx scripts/ios-device-family.ts --plist path/to/Info.plist [--report device-family.txt]
//
// UIDeviceFamily is a plist array. PlistBuddy prints an array as three lines, which is why counting
// nonempty lines always misses:
//
//   Array {
//       1
//   }
//
// This reader takes that print, keeps the element lines only, and compares the exact list with [1].
// UIDeviceFamily holds integers, so every element must print as a plain integer in the text this
// parser reads: a quoted string element, a float, or a word fails closed instead of being stripped
// into a number it never was. The limit, plainly: whether real PlistBuddy on the runner quotes a
// string element at all is unproved here, so a print of 1 is accepted on text alone. Real
// PlistBuddy type printing and the real built plist stay runner residuals.
// A correct iPhone only app prints one element; a universal app prints 1 and 2; a plist without the
// key fails closed before the value is read. Exit 0 only for exactly [1].
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

/** The only accepted device family list: iPhone. LabelLeaf sets supportsTablet false. */
export const IPHONE_ONLY = ["1"] as const;

/**
 * Reads the element lines of a PlistBuddy array print. Throws on any other shape, so a missing key or
 * a changed print format fails closed instead of being counted as one element. Elements must be
 * plain integers, the type UIDeviceFamily holds: a quoted "1" is a string element and is refused as
 * one, never unquoted into the integer 1, and a float, a word, a boolean, or a nested collection
 * line is refused the same way.
 */
export function parsePlistBuddyArray(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length < 2 || lines[0] !== "Array {" || lines[lines.length - 1] !== "}") {
    throw new Error(`not a PlistBuddy array print: ${JSON.stringify(text)}`);
  }
  const values = lines.slice(1, -1);
  if (values.length === 0) throw new Error("UIDeviceFamily is an empty array");
  for (const value of values) {
    if (!/^-?(0|[1-9]\d*)$/.test(value)) {
      throw new Error(`UIDeviceFamily element ${JSON.stringify(value)} is not a plain integer`);
    }
  }
  return values;
}

/** The problems with a device family list. An empty list means iPhone only. */
export function judgeDeviceFamily(values: string[]): string[] {
  const expected = IPHONE_ONLY.join(", ");
  if (values.length === 1 && values[0] === IPHONE_ONLY[0]) return [];
  return [
    `UIDeviceFamily is [${values.join(", ")}], not [${expected}]: the app sets supportsTablet false, so it must be iPhone only`,
  ];
}

function main(argv: string[]): number {
  const flag = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const plist = flag("plist");
  const report = flag("report");
  if (!plist) {
    console.error("usage: ios-device-family.ts --plist <Info.plist> [--report file]");
    return 2;
  }

  const lines: string[] = [];
  const say = (s = "") => {
    console.log(s);
    lines.push(s);
  };

  let printed: string;
  try {
    printed = execFileSync("/usr/libexec/PlistBuddy", ["-c", "Print UIDeviceFamily", plist], {
      encoding: "utf8",
    });
  } catch (err) {
    say(`DEVICE FAMILY: FAIL. Cannot read UIDeviceFamily from ${plist}.`);
    say(`  ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
    if (report) writeFileSync(report, `${lines.join("\n")}\n`);
    return 1;
  }

  let values: string[];
  try {
    values = parsePlistBuddyArray(printed);
  } catch (err) {
    say("DEVICE FAMILY: FAIL. The plist array could not be read.");
    say(`  ${err instanceof Error ? err.message : String(err)}`);
    if (report) writeFileSync(report, `${lines.join("\n")}\n`);
    return 1;
  }

  const problems = judgeDeviceFamily(values);
  say(`UIDeviceFamily: [${values.join(", ")}]`);
  if (problems.length) {
    say("DEVICE FAMILY: FAIL");
    for (const p of problems) say(`  ${p}`);
  } else {
    say("DEVICE FAMILY: PASS. Exactly iPhone, family 1 and nothing else.");
  }
  if (report) writeFileSync(report, `${lines.join("\n")}\n`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] && process.argv[1].endsWith("ios-device-family.ts")) {
  process.exit(main(process.argv.slice(2)));
}
