import { describe, expect, it } from "vitest";
import { KEW } from "../data";
import { checkName } from "./check";

const opts = { kew: KEW };
const first = (t: string) => checkName(t, opts);
const line = (t: string) => {
  const o = first(t).offers[0];
  return `${o.line1}|${o.line2}`;
};

describe("Kew answer states on real grower labels", () => {
  it("accepted", () => expect(first("Hoya carnosa").kew.state).toBe("accepted"));
  it("listed but not accepted is said as such (Calathea orbifolia)", () => {
    const r = first("Calathea orbifolia");
    expect(r.kew.state).toBe("listed_not_accepted");
    expect(r.kew.text).toContain("not as an accepted name");
  });
  it("genus not covered, named plainly (Ficus)", () => {
    const r = first("Ficus lyrata");
    expect(r.kew.state).toBe("genus_not_covered");
    expect(r.kew.text).toContain("Ficus is not one of them");
    expect(r.offers[0].line1).toBe("Ficus lyrata");
  });
  it("a genus slip within typo distance offers the covered genus", () => {
    const r = first("Hoyya carnosa");
    expect(r.kew.state).toBe("genus_not_covered");
    expect(r.offers.some((o) => o.line1 === "Hoya carnosa")).toBe(true);
  });
  it("not listed", () => expect(first("Hoya zzzznotreal").kew.state).toBe("not_listed"));
  it("every checked name carries an answer", () => {
    for (const t of ["Hoya", "Hoya sp. PNG 123", "Hoya carnosa x Hoya pubicalyx", "Ficus lyrata"]) {
      expect(first(t).kew.state).toBeTruthy();
    }
  });
});

describe("case", () => {
  it("Hoya Carnosa and HOYA CARNOSA reach the species check before any cultivar guess", () => {
    for (const t of ["Hoya Carnosa", "HOYA CARNOSA", "hoya carnosa"]) {
      const r = first(t);
      expect(r.kew.state).toBe("accepted");
      expect(r.offers[0].line1).toBe("Hoya carnosa");
      expect(r.offers[0].line2).toBe("");
    }
  });
  it("asTyped keeps exactly what was typed", () => {
    expect(first("HOYA CARNOSA").asTyped.line1).toBe("HOYA CARNOSA");
  });
});

describe("grower forms", () => {
  it("subspecies stays in the name, not a cultivar", () => {
    expect(line("Hoya australis subsp. sana")).toBe("Hoya australis subsp. sana|");
    expect(line("Hoya australis ssp. sana")).toBe("Hoya australis subsp. sana|");
  });
  it("variety and forma", () => {
    expect(line("hoya carnosa var. compacta")).toBe("Hoya carnosa var. compacta|");
    expect(line("Hoya carnosa f. variegata")).toBe("Hoya carnosa f. variegata|");
  });
  it("accession numbers print as typed, never as a quoted cultivar", () => {
    expect(line("Hoya sp. PNG 123")).toBe("Hoya sp.|PNG 123");
    expect(line("Hoya carnosa clone 4")).toBe("Hoya carnosa|clone 4");
    expect(line("Hoya carnosa #12")).toBe("Hoya carnosa|#12");
  });
  it("authors are not made into cultivars", () => {
    expect(line("Hoya carnosa (L.f.) R.Br.")).toBe("Hoya carnosa|(L.f.) R.Br.");
  });
  it("a cultivar with an apostrophe keeps it", () => {
    expect(line("Hoya carnosa 'O'Brien'")).toBe("Hoya carnosa|'O'Brien'");
    expect(first("Hoya carnosa 'O'Brien'").asTyped.line2).toBe("'O'Brien'");
  });
  it("an aff. or cf. name is still checked", () => {
    expect(first("Hoya cf. carnosa").kew.state).toBe("accepted");
  });
});
