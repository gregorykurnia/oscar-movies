import { describe, expect, it } from "vitest";
import { filmMeta, primaryCountry, submittingCountry } from "./flags";

describe("primaryCountry", () => {
  it("is the first production country of a co-production", () => {
    expect(primaryCountry(["fr", "BR", "NL"])).toBe("FR");
    expect(primaryCountry(["GB", "US"], [])).toBe("GB");
  });

  it("is the submitting country, even one not among the production countries", () => {
    expect(primaryCountry(["FR", "BR"], [{ year: 2024, country: "BR" }])).toBe("BR");
    expect(primaryCountry(["FR"], [{ year: 2024, country: "BE" }])).toBe("BE");
  });

  it("is the latest year's submitting country for a film submitted twice", () => {
    const submissions = [
      { year: 2023, country: "FR" },
      { year: 2025, country: "TN" },
      { year: 2024, country: "DZ" },
    ];
    expect(primaryCountry(["FR", "TN"], submissions)).toBe("TN");
  });

  it("ignores a submission without a country", () => {
    expect(primaryCountry(["US"], [{ year: 2024, country: null }])).toBe("US");
  });

  it("is null for a film with no country at all", () => {
    expect(primaryCountry([])).toBeNull();
  });
});

describe("submittingCountry", () => {
  it("is the latest year's country, in upper case", () => {
    expect(submittingCountry([{ year: 2023, country: "FR" }, { year: 2025, country: "tn" }, { year: 2024, country: "DZ" }])).toBe("TN");
  });

  it("skips a submission without a country, and is null for a film never submitted", () => {
    expect(submittingCountry([{ year: 2023, country: "FR" }, { year: 2025, country: null }])).toBe("FR");
    expect(submittingCountry([{ year: 2025, country: null }])).toBeNull();
    expect(submittingCountry([])).toBeNull();
  });
});

describe("filmMeta", () => {
  it("names the submitting country in place of International, with the other categories after it", () => {
    expect(filmMeta({ year: 2024, categories: ["Picture", "International"], submittedBy: "BR" })).toBe("2024 · Submitted by Brazil · Picture");
    expect(filmMeta({ year: 2024, categories: ["Best Picture", "Documentary", "International"], submittedBy: "BR" })).toBe(
      "2024 · Submitted by Brazil · Best Picture, Documentary",
    );
    expect(filmMeta({ year: 2025, categories: ["International"], submittedBy: "NO" })).toBe("2025 · Submitted by Norway");
  });

  it("reads as before for a film that wasn't submitted or whose country isn't known", () => {
    expect(filmMeta({ year: 2025, categories: ["Picture"], submittedBy: null })).toBe("2025 · Picture");
    expect(filmMeta({ year: 2025, categories: ["Picture", "International"], submittedBy: null })).toBe("2025 · Picture, International");
    expect(filmMeta({ year: 2025, categories: [], submittedBy: null })).toBe("2025");
  });
});
