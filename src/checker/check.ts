import { composeBotanicalLine1, composeBotanicalLine2, composeDisplayName } from "../core/naming";
import { MAX_NAME_LENGTH, formCodeFromQualifier, type PlantName } from "../core/types";
import { checkAgainstRegister } from "./cultivars";
import { checkAgainstKew, kewGenusFor } from "./kew";
import { crossFormulaLines, parseTypedName, splitAsTyped } from "./parse";
import { collapseSpaces, editDistance, straightenQuotes, typoLimit } from "./text";
import type { CheckOptions, CheckResult, KewAnswer, KewData, Offer, OfferLayer } from "./types";

/** The two label lines for structured name fields, through the lifted composer. */
export function composeLines(name: PlantName): { line1: string; line2: string } {
  return {
    line1: composeBotanicalLine1({
      genus: name.genus,
      species: name.species,
      form_code: formCodeFromQualifier(name.qualifier),
      hybrid: name.hybrid,
      infra: name.infra,
    }),
    line2: composeBotanicalLine2({ cultivar: name.cultivar, name_type: name.name_type }),
  };
}

const cap1 = (w: string) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w);

/**
 * Reads capitals the way a grower means them, only for the checks. The name printed on the label is
 * never changed by this, only by an offer the grower taps.
 * ALL CAPS: the genus and species words are lowercased, and later words are set to capitals first.
 * Mixed case, as in Hoya Carnosa: when Kew covers the genus and knows the second word as a species of it,
 * that word is read as the species, so it is checked before anyone guesses it is a cultivar.
 */
export function readCapitals(text: string, kew?: KewData): string {
  const t = collapseSpaces(text);
  if (/['"‘“’”]/.test(t)) return t;
  const words = t.split(" ");
  if (words.length >= 2 && /[A-Z]{2}/.test(t) && t === t.toUpperCase() && !/\d/.test(t)) {
    return [words[0].toLowerCase(), words[1].toLowerCase(), ...words.slice(2).map(cap1)].join(" ");
  }
  if (kew && words.length >= 2) {
    const g = kewGenusFor(kew, words[0]);
    const second = words[1].toLowerCase();
    if (g && words[1] !== second && (g.accepted.includes(second) || g.listed?.includes(second) || second in g.synonyms)) {
      return [words[0], second, ...words.slice(2)].join(" ");
    }
  }
  return t;
}

const nameOf = (genus: string, species: string) => `${genus} ${species}`;

function kewAnswerFor(kew: KewData | undefined, parsed: PlantName, crossed: boolean): { answer: KewAnswer; closeGenus?: string } {
  if (crossed) return { answer: { state: "nothing_to_check", text: "Crosses are not checked against Kew." } };
  if (!kew) return { answer: { state: "nothing_to_check", text: "Kew names are not loaded, so this name was not checked." } };
  if (!parsed.genus) return { answer: { state: "nothing_to_check", text: "Type a name to check it against Kew." } };
  const genus = kewGenusFor(kew, parsed.genus);
  const covered = Object.keys(kew.genera).length;
  if (!genus) {
    const typed = parsed.genus.toLowerCase();
    const near = Object.keys(kew.genera).find((g) => editDistance(typed, g, typoLimit(g.length)) <= typoLimit(g.length) && g !== typed);
    const named = cap1(parsed.genus);
    return {
      answer: {
        state: "genus_not_covered",
        text: `Kew checking covers ${covered} plant groups: ${Object.values(kew.genera).map((g) => g.name).join(", ")}. ${named} is not one of them, so this name was not checked. It stays as you typed it.`,
      },
      closeGenus: near,
    };
  }
  if (!parsed.species) {
    const text = parsed.qualifier === "sp." ? "An sp. name has no species to check against Kew." : `Add a species to check it against Kew's ${genus.name} names.`;
    return { answer: { state: "nothing_to_check", text } };
  }
  const f = checkAgainstKew(kew, parsed);
  const label = nameOf(genus.name, parsed.species.toLowerCase());
  if (f.kind === "known") {
    return {
      answer: f.listedOnly
        ? { state: "listed_not_accepted", text: `Kew lists ${label}, but not as an accepted name.` }
        : { state: "accepted", text: `Kew lists ${label} as an accepted name.` },
    };
  }
  if (f.kind === "synonym") {
    const r = f.replacement;
    return { answer: { state: "listed_not_accepted", text: `Kew lists ${label}, but not as an accepted name. It is another name for ${nameOf(r.genus, r.species)}.` } };
  }
  if (f.kind === "close") {
    return { answer: { state: "not_listed", text: `Kew does not list ${label}. Close names it does list: ${f.options.join(", ")}.` } };
  }
  return { answer: { state: "not_listed", text: `Kew does not list ${label}. The name stays as you typed it.` } };
}

function makeOffer(layer: OfferLayer, name: PlantName, reason: string): Offer {
  const { line1, line2 } = composeLines(name);
  return { id: `${layer}:${composeDisplayName(line1, line2)}`, layer, name, line1, line2, reason };
}

/**
 * Three layers, in this order: format, Kew, cultivar register.
 *
 * The result is a list of suggestions. Nothing here changes a name. The
 * grower taps one offer or keeps the name as typed. With no Kew data and no
 * register data, the only offer is the format offer.
 */
export function checkName(rawTyped: string, options: CheckOptions = {}): CheckResult {
  // A long paste is cut to a length no label can show, before any work is done on it.
  const typed = (rawTyped ?? "").slice(0, MAX_NAME_LENGTH);
  const asTyped = splitAsTyped(typed);
  const parsed = parseTypedName(readCapitals(typed, options.kew));
  const offers: Offer[] = [];
  const notes: string[] = [];

  if (!collapseSpaces(typed)) return { offers, notes, asTyped, kew: { state: "nothing_to_check", text: "" } };

  // A cross between two species cannot be held in the name fields, so it gets
  // its own format offer. Kew and register checks do not cover crosses yet.
  const cross = crossFormulaLines(typed);
  if (cross) {
    return {
      offers: [
        {
          id: `format:${composeDisplayName(cross.line1, cross.line2)}`,
          layer: "format",
          name: null,
          line1: cross.line1,
          line2: cross.line2,
          reason: "Genus capitalized and the cross written with the multiplication sign. Every word is as you typed it.",
        },
      ],
      notes: ["This looks like a cross between two species."],
      asTyped,
      kew: kewAnswerFor(options.kew, parsed, true).answer,
    };
  }

  // Layer 1: format. Always first.
  const formatted = makeOffer("format", parsed, "");
  const typedDisplay = composeDisplayName(asTyped.line1, asTyped.line2);
  const sameAsTyped = straightenQuotes(typedDisplay) === composeDisplayName(formatted.line1, formatted.line2);
  offers.push({
    ...formatted,
    reason: sameAsTyped ? "This follows botanical form." : "Capital letters, quotes, and marks set to botanical form.",
  });

  // Layer 3 first, so Kew offers can carry the registered spelling too.
  let cultivar = parsed.cultivar;
  let registerNote = "";
  if (options.cultivars && parsed.genus && parsed.cultivar && parsed.name_type === "Cultivar") {
    const found = checkAgainstRegister(options.cultivars, parsed.genus, parsed.cultivar);
    if (found.kind === "respell") {
      cultivar = found.registered;
      registerNote = `Registered spelling in the ${found.register}.`;
    } else if (found.kind === "unlisted") {
      notes.push(`The ${found.register} does not list ${parsed.cultivar}. The name stays as typed.`);
    }
  }

  // Layer 2: Kew.
  if (options.kew && parsed.species) {
    const finding = checkAgainstKew(options.kew, parsed);
    if (finding.kind === "known") {
      if (finding.genus.hybrids.includes(parsed.species.toLowerCase()) && !parsed.hybrid) {
        offers.push(
          makeOffer("kew", { ...parsed, cultivar, hybrid: true }, `Kew lists ${finding.genus.name} ${parsed.species.toLowerCase()} as a hybrid.`)
        );
      }
    } else if (finding.kind === "synonym") {
      const { genus, species } = finding.replacement;
      const isHybrid = finding.genus.hybrids.includes(species);
      offers.push(
        makeOffer(
          "kew",
          { ...parsed, genus, species, cultivar, hybrid: parsed.hybrid || isHybrid },
          `Kew lists ${parsed.species} as another name for ${genus} ${species}.`
        )
      );
    } else if (finding.kind === "close") {
      for (const species of finding.options) {
        const isHybrid = finding.genus.hybrids.includes(species);
        offers.push(
          makeOffer(
            "kew",
            { ...parsed, genus: finding.genus.name, species, cultivar, hybrid: parsed.hybrid || isHybrid },
            `Kew lists ${finding.genus.name} ${species}. Did you mean that?`
          )
        );
      }
    }
  }

  // The answer for every checked name, and a genus offer when the genus looks like a slip.
  const { answer: kewAnswer, closeGenus } = kewAnswerFor(options.kew, parsed, false);
  if (closeGenus && options.kew) {
    const g = options.kew.genera[closeGenus];
    offers.push(makeOffer("kew", { ...parsed, genus: g.name, cultivar }, `Kew checking covers ${g.name}. Did you mean that?`));
  }

  // Layer 3 offer on its own, when the species needs no Kew change.
  if (cultivar !== parsed.cultivar && !offers.some((o) => o.layer === "kew" && o.line2 === composeLines({ ...parsed, cultivar }).line2)) {
    offers.push(makeOffer("cultivar", { ...parsed, cultivar }, registerNote));
  }

  // The grower's usual genus. A suggestion for a lone lowercase word, never applied.
  const usual = options.usualGenus?.trim();
  const words = collapseSpaces(typed).split(" ");
  if (usual && words.length === 1 && /^[a-z]/.test(words[0]) && !parsed.species) {
    offers.push(
      makeOffer("usual", { ...parsed, genus: usual, species: words[0].toLowerCase() }, `Uses your usual genus, ${usual}.`)
    );
  }

  // Drop repeats, keep first.
  const seen = new Set<string>();
  const unique = offers.filter((o) => (seen.has(o.id) ? false : (seen.add(o.id), true)));
  return { offers: unique, notes, asTyped, kew: kewAnswer };
}
