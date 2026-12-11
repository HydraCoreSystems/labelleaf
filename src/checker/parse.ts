import { composeBotanicalLine2 } from "../core/naming";
import { EMPTY_NAME, type PlantName, type Qualifier } from "../core/types";
import { collapseSpaces, straightenQuotes } from "./text";

const QUALIFIERS: Record<string, Qualifier> = {
  aff: "aff.",
  "aff.": "aff.",
  cf: "cf.",
  "cf.": "cf.",
  sp: "sp.",
  "sp.": "sp.",
};

const HYBRID_MARKS = new Set(["×", "x", "X"]);

/** Ranks below species, as growers write them, mapped to the form that prints. */
const RANKS: Record<string, string> = {
  var: "var.", "var.": "var.", subsp: "subsp.", "subsp.": "subsp.", ssp: "subsp.", "ssp.": "subsp.",
  f: "f.", "f.": "f.", fo: "f.", "fo.": "f.", forma: "f.",
};

/** Words that start an accession, clone or collection note rather than a cultivar name. */
const NOTE_WORDS = new Set(["clone", "acc", "acc.", "accession", "no", "no.", "ex", "coll.", "collection", "cv"]);

/**
 * True when leftover words read as a note and not a cultivar: an accession or clone number, a collector
 * mark, or an author citation. Such words print as typed, without quotes. When it is unclear, the words
 * are left to the cultivar rule, which the grower can always override with Keep exactly as typed.
 */
export function looksLikeNote(words: string[]): boolean {
  if (!words.length) return false;
  return words.some((w) => /\d/.test(w) || w.startsWith("#") || w.startsWith("(") || NOTE_WORDS.has(w.toLowerCase()) || /^[A-Z][A-Za-z]*\.[A-Za-z.]*$/.test(w));
}

/**
 * The quoted cultivar, found from the first opening quote to the last matching quote, so an apostrophe
 * inside a name such as 'O'Brien' stays part of it. An opening quote must start the text or follow a space.
 */
export function findQuoted(text: string): { start: number; end: number; inner: string } | null {
  const open = /(^|\s)(['"])/.exec(text);
  if (!open) return null;
  const start = open.index + open[1].length;
  const end = text.lastIndexOf(open[2]);
  if (end <= start) return null;
  return { start, end: end + 1, inner: text.slice(start + 1, end) };
}

/**
 * Turns what a grower typed into structured name fields.
 *
 * Rules, in order:
 * 1. A quoted part is the cultivar.
 * 2. A lone x or the multiplication sign marks a hybrid.
 * 3. aff, cf, and sp are qualifiers, with or without the dot.
 * 4. The first word is the genus.
 * 5. A second word that starts with a lowercase letter is the species.
 *    A second word that starts with a capital letter begins the cultivar,
 *    because species epithets are lowercase by convention.
 * 6. Any words left over make up the cultivar.
 *
 * This only reads. The grower still picks from the offers.
 */
export function parseTypedName(raw: string): PlantName {
  let text = collapseSpaces(straightenQuotes(raw ?? ""));
  const name: PlantName = { ...EMPTY_NAME };
  if (!text) return name;

  // 1. Quoted cultivar.
  const quoted = findQuoted(text);
  if (quoted) {
    name.cultivar = collapseSpaces(quoted.inner);
    text = collapseSpaces(`${text.slice(0, quoted.start)} ${text.slice(quoted.end)}`);
  }

  // 2 and 3. Hybrid mark and qualifier, wherever they sit.
  const rest: string[] = [];
  for (const word of text.split(" ").filter(Boolean)) {
    const q = QUALIFIERS[word.toLowerCase()];
    if (q && !name.qualifier) {
      name.qualifier = q;
    } else if (HYBRID_MARKS.has(word) && rest.length >= 1) {
      name.hybrid = true;
    } else {
      rest.push(word);
    }
  }

  // 4. Genus.
  if (rest.length) name.genus = rest.shift() as string;

  // 5 and 6. Species, then cultivar words.
  if (rest.length) {
    const next = rest[0];
    const startsLower = next.charAt(0) === next.charAt(0).toLowerCase() && /[a-z]/i.test(next.charAt(0));
    if (startsLower) {
      name.species = (rest.shift() as string).toLowerCase();
    }
  }
  // A rank below species and its epithet: var. compacta, subsp. sana, f. variegata.
  if (name.species && rest.length >= 2 && RANKS[rest[0].toLowerCase()] && /^[a-z-]+$/i.test(rest[1])) {
    name.infra = `${RANKS[rest[0].toLowerCase()]} ${rest[1].toLowerCase()}`;
    rest.splice(0, 2);
  }
  if (rest.length) {
    if (!name.cultivar && looksLikeNote(rest)) {
      // Printed as typed on line two, with no quotes, and never called a cultivar.
      name.cultivar = rest.join(" ");
      name.name_type = "Descriptor";
    } else {
      const leftover = rest.join(" ");
      name.cultivar = name.cultivar ? `${leftover} ${name.cultivar}` : leftover;
    }
  }

  if (name.name_type !== "Descriptor") name.cultivar = capitalizeIfAllLowercase(name.cultivar);

  return name;
}

/**
 * Cultivar names carry capitals by convention. If the grower typed the whole
 * cultivar in lowercase, capitalize each word. Any capital the grower typed
 * is left alone, so names like "de Vries" survive.
 */
export function capitalizeIfAllLowercase(cultivar: string): string {
  if (!cultivar || cultivar !== cultivar.toLowerCase()) return cultivar;
  return cultivar
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * The name exactly as typed, split into two lines. A quoted part starts line
 * two. With no quote, the whole text is line one. Never changes a letter.
 */
export function splitAsTyped(raw: string): { line1: string; line2: string } {
  const text = collapseSpaces(raw ?? "");
  // A quote starts line two only at the start of the text or after a space, never inside a word like O'Brien.
  const m = /(^|\s)['"‘“]/.exec(text);
  if (!m) return { line1: text, line2: "" };
  const at = m.index + m[1].length;
  if (at === 0) return { line1: text, line2: "" };
  return { line1: text.slice(0, at).trim(), line2: text.slice(at).trim() };
}

/**
 * A cross between two species, such as "hoya archboldiana x pubicalyx cf.".
 * The lifted composer only writes "Genus × species", so a cross cannot be
 * built from fields. Rather than guess a convention, this keeps every word the
 * grower typed, capitalizes the genus, and writes the mark as the
 * multiplication sign. Returns null when the text is not a cross.
 */
export function crossFormulaLines(raw: string): { line1: string; line2: string } | null {
  const typed = splitAsTyped(straightenQuotes(raw ?? ""));
  const words = typed.line1.split(" ").filter(Boolean);
  const markAt = words.findIndex((w, i) => i >= 2 && HYBRID_MARKS.has(w));
  if (markAt < 0 || markAt === words.length - 1) return null;

  const line1 = words
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : i >= 2 && HYBRID_MARKS.has(w) ? "\u00D7" : w))
    .join(" ");
  const inner = typed.line2.replace(/^['"]+|['"]+$/g, "").trim();
  const line2 = inner ? composeBotanicalLine2({ cultivar: capitalizeIfAllLowercase(inner), name_type: "Cultivar" }) : "";
  return { line1, line2 };
}
