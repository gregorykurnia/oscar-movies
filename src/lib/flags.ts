// One flag per film (plan §3.2, guide §7 Flags), and the words that name its country. Client
// components import from here, not from `Flag.tsx`, which carries every flag's artwork.

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/** The country's English name ("Brazil") from its ISO 3166-1 alpha-2 code; the code if unknown. */
export function countryName(code: string): string {
  try {
    return regionNames.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** An International Feature submission: the film year and the country that submitted it. */
export type Submission = { year: number; country: string | null };

/**
 * The country that submitted the film for International Feature, as an upper-case ISO code: the
 * latest year's if more than one. Null when it was never submitted.
 */
export function submittingCountry(submissions: Submission[]): string | null {
  let latest: Submission | null = null;
  for (const s of submissions) {
    if (s.country && (!latest || s.year > latest.year)) latest = s;
  }
  return latest?.country?.toUpperCase() ?? null;
}

/**
 * The film's primary country as an upper-case ISO code. A film that was submitted for
 * International Feature shows the country that submitted it (the latest year if more than one,
 * even when that country isn't among its production countries); any other film shows the first
 * production country (`countries` is stored main first). Null when the film has neither.
 */
export function primaryCountry(countries: string[], submissions: Submission[] = []): string | null {
  return submittingCountry(submissions) ?? (countries[0]?.toUpperCase() || null);
}

/**
 * The line under a film's title on the Watch list and in search, without what the caller adds after
 * it: "2024 · Submitted by Brazil · Picture". The submitting country takes International's place;
 * a film whose country isn't known keeps the category's name.
 */
export function filmMeta({ year, categories, submittedBy }: { year: number; categories: string[]; submittedBy: string | null }): string {
  const others = submittedBy ? categories.filter((name) => name !== "International") : categories;
  return [String(year), submittedBy ? `Submitted by ${countryName(submittedBy)}` : "", others.join(", ")].filter(Boolean).join(" · ");
}
