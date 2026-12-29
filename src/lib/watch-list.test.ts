import { describe, expect, it } from "vitest";
import type { StagedFilm, WantedFilm } from "@/data/watch-list";
import type { Outcome } from "@/lib/stage";
import registry from "../../data/awards.json";
import { LINEUP_FESTIVAL_NAMES, LINEUP_FESTIVALS } from "./lineup";
import {
  moveItem,
  orderToSave,
  parseWatchQuery,
  platformOptions,
  positionText,
  releaseLine,
  releaseLineText,
  reorderWords,
  sortWanted,
  sortWatchList,
  switchWatchView,
  todayInJakarta,
  watchHref,
  watchPlatforms,
  debutText,
  festivalSections,
  filterCategory,
  filterFilms,
  filterWanted,
  hasWatchFilters,
  clearWatchFilters,
  filterQueue,
  wantedCount,
  noWatchMatches,
} from "./watch-list";

let nextId = 1;
function film(title: string, stage: Outcome | null, nominations: number, average: number | null, chance: number | null = null): StagedFilm {
  return {
    film: {
      id: nextId++,
      slug: title.toLowerCase(),
      title,
      originalTitle: null,
      originalLang: null,
      year: 2025,
      countries: [],
      flag: null,
      scores: { imdb: null, rt: null, mc: null, tmdb: null, lb: null, average, count: average === null ? 0 : 4 },
    },
    stage,
    pill: null,
    categories: [],
    submittedBy: null,
    debut: null,
    nominations,
    chance,
  };
}

const titles = (films: StagedFilm[]) => films.map((f) => f.film.title);

describe("the address", () => {
  it("reads the sort and show all, and ignores anything else", () => {
    expect(parseWatchQuery({})).toEqual({ sort: "release", all: false });
    expect(parseWatchQuery({ sort: "stage" })).toEqual({ sort: "stage", all: false });
    expect(parseWatchQuery({ sort: "nominations", all: "1" })).toEqual({ sort: "nominations", all: true });
    expect(parseWatchQuery({ sort: ["average", "stage"] })).toEqual({ sort: "average", all: false });
    expect(parseWatchQuery({ sort: "chance" })).toEqual({ sort: "chance", all: false });
    expect(parseWatchQuery({ sort: "popular", all: "yes" })).toEqual({ sort: "release", all: false });
  });

  it("writes only what differs from the defaults", () => {
    expect(watchHref({ sort: "release", all: false })).toBe("/watch-list");
    expect(watchHref({ sort: "mine", all: false })).toBe("/watch-list?sort=mine");
    expect(watchHref({ sort: "stage", all: false })).toBe("/watch-list?sort=stage");
    expect(watchHref({ sort: "average", all: false })).toBe("/watch-list?sort=average");
    expect(watchHref({ sort: "nominations", all: true })).toBe("/watch-list?sort=nominations&all=1");
  });

  it("round-trips Starred across sort and filter links and clears it with the other filters", () => {
    const state = parseWatchQuery({ sort: "mine", all: "1", platform: "Netflix", release: "out", starred: "1" }, ["Netflix"]);
    expect(state.starred).toBe(true);
    expect(hasWatchFilters({ sort: "mine", all: false, starred: true })).toBe(true);
    expect(watchHref({ ...state, sort: "stage" })).toBe("/watch-list?sort=stage&all=1&platform=Netflix&release=out&starred=1");
    expect(watchHref({ ...state, starred: false })).toBe("/watch-list?sort=mine&all=1&platform=Netflix&release=out");
    expect(watchHref(clearWatchFilters(state))).toBe("/watch-list?sort=mine&all=1");
  });

  it.each([undefined, "", "0", "true", "01", ["1", "0"], ["0", "1"]].map((starred) => ({ starred })))("ignores starred=$starred", ({ starred }) => {
    expect(parseWatchQuery({ starred }).starred).toBeUndefined();
  });
});

describe("the category filter", () => {
  const base = { sort: "release", all: false } as const;
  const inCategory = (title: string, categories: string[], submittedBy: string | null = null, favorite = false) => ({
    ...film(title, null, 0, null), categories, submittedBy, favorite, releaseOn: null, platform: "Netflix",
  });
  const films = [
    inCategory("Both", ["Picture", "International"], "BR", true),
    inCategory("Picture only", ["Picture"]),
    inCategory("Submitted", [], "NO"),
    inCategory("No country", ["International"]),
    inCategory("Cartoon", ["Animated"], null, true),
  ];

  it("round-trips through the address with the other filters, ignores unknown values and clears", () => {
    const state = parseWatchQuery({ sort: "stage", all: "1", category: "international", platform: "none", release: "tbd", starred: "1" });
    expect(state.category).toBe("international");
    expect(watchHref(state)).toBe("/watch-list?sort=stage&all=1&category=international&platform=none&release=tbd&starred=1");
    expect(watchHref(clearWatchFilters(state))).toBe("/watch-list?sort=stage&all=1");
    expect(parseWatchQuery({ category: ["animated", "picture"] }).category).toBe("animated");
    for (const category of ["", "International", "short", undefined]) expect(parseWatchQuery({ category })).toEqual(base);
    expect(hasWatchFilters({ ...base, category: "picture" })).toBe(true);
  });

  it("matches the category's name, and any submitted film for International", () => {
    expect(titles(filterCategory(films, undefined))).toEqual(titles(films));
    expect(titles(filterCategory(films, "picture"))).toEqual(["Both", "Picture only"]);
    expect(titles(filterCategory(films, "international"))).toEqual(["Both", "Submitted", "No country"]);
    expect(titles(filterCategory(films, "animated"))).toEqual(["Cartoon"]);
    expect(filterCategory(films, "documentary")).toEqual([]);
  });

  it("narrows Want to watch and the queue, together with the other filters", () => {
    const state = { ...base, category: "international" } as const;
    expect(titles(filterWanted(films, state, "2026-11-11"))).toEqual(["Both", "Submitted", "No country"]);
    expect(titles(filterWanted(films, { ...state, starred: true }, "2026-11-11"))).toEqual(["Both"]);
    expect(filterWanted(films, { ...state, platform: "MUBI" }, "2026-11-11")).toEqual([]);
    expect(titles(filterQueue(films, state))).toEqual(["Both", "Submitted", "No country"]);
    expect(titles(filterQueue(films, { ...state, starred: true }))).toEqual(["Both"]);
    expect(filterQueue(films, { ...state, platform: "Netflix" })).toEqual([]);
    expect(filterQueue(films, { ...state, release: "tbd" })).toEqual([]);
  });

  it("is named after Starred and before the platform when nothing matches", () => {
    expect(noWatchMatches(12, { ...base, category: "international" })).toBe("None of the 12 films you want to watch is in International.");
    expect(noWatchMatches(12, { ...base, category: "international", platform: "MUBI" })).toBe(
      "None of the 12 films you want to watch is in International and on MUBI.",
    );
    expect(noWatchMatches(12, { ...base, category: "animated", starred: true, release: "out" })).toBe(
      "None of the 12 films you want to watch is starred and in Animated and out now.",
    );
  });
});

describe("the first festival", () => {
  const base = { sort: "release", all: false } as const;
  const at = (title: string, festival: string | null, section = "", sectionOrder = 1, year = 2026) => ({
    ...film(title, null, 0, null), categories: ["Picture"], favorite: false, releaseOn: null, platform: "Netflix",
    debut: festival ? { festival, year, section, sectionOrder } : null,
  });
  const films = [
    at("Week", "cannes", "Critics' Week", 7),
    at("Regard", "cannes", "Un Certain Regard", 3),
    at("Comp", "cannes", "In Competition", 1),
    at("Older regard", "cannes", "Un Certain Regard", 2, 2025),
    at("Lido", "venice", "In Competition", 1),
    at("Nowhere", null),
  ];

  it("reads as the festival, the year and the section; nothing for a film in no lineup", () => {
    expect(debutText(films[2].debut)).toBe("Cannes 2026 · In Competition");
    expect(debutText(null)).toBeNull();
  });

  it("names each lineup festival as the registry does", () => {
    const names = Object.fromEntries(registry.filter((a) => LINEUP_FESTIVALS.includes(a.slug)).map((a) => [a.slug, a.shortName]));
    expect(LINEUP_FESTIVAL_NAMES).toEqual(names);
  });

  it("lists a festival's sections once each, in programme order", () => {
    expect(festivalSections(films, "cannes")).toEqual(["In Competition", "Un Certain Regard", "Critics' Week"]);
    expect(festivalSections(films, "berlin")).toEqual([]);
  });

  it("filters by festival, section and category, in every list", () => {
    expect(titles(filterFilms(films, {}))).toEqual(titles(films));
    expect(titles(filterFilms(films, { festival: "cannes" }))).toEqual(["Week", "Regard", "Comp", "Older regard"]);
    expect(titles(filterFilms(films, { festival: "cannes", section: "In Competition" }))).toEqual(["Comp"]);
    expect(filterFilms(films, { festival: "cannes", category: "animated" })).toEqual([]);
    const state = { ...base, festival: "venice" };
    expect(titles(filterWanted(films, state, "2026-11-11"))).toEqual(["Lido"]);
    expect(filterWanted(films, { ...state, platform: "MUBI" }, "2026-11-11")).toEqual([]);
    expect(titles(filterQueue(films, state))).toEqual(["Lido"]);
  });

  it("round-trips through the address, and ignores unknown festivals and sections", () => {
    const state = parseWatchQuery({ festival: "cannes", section: "critics' week", platform: "none" }, [], films);
    expect(state).toEqual({ ...base, festival: "cannes", section: "Critics' Week", platform: "none" });
    const href = watchHref(state);
    expect(href).toBe("/watch-list?festival=cannes&section=Critics%27+Week&platform=none");
    expect(parseWatchQuery(Object.fromEntries(new URL(href, "http://x").searchParams), [], films)).toEqual(state);
    expect(hasWatchFilters({ ...base, festival: "cannes" })).toBe(true);
    expect(watchHref(clearWatchFilters(state))).toBe("/watch-list");
    expect(parseWatchQuery({ festival: "locarno", section: "In Competition" }, [], films)).toEqual(base);
    expect(parseWatchQuery({ section: "In Competition" }, [], films)).toEqual(base);
    expect(parseWatchQuery({ festival: "venice", section: "Un Certain Regard" }, [], films)).toEqual({ ...base, festival: "venice" });
  });

  it("is named when nothing matches", () => {
    expect(noWatchMatches(12, { ...base, festival: "tiff" })).toBe("None of the 12 films you want to watch is from TIFF.");
    expect(noWatchMatches(5, { ...base, view: "watched", category: "animated", festival: "cannes", section: "In Competition" })).toBe(
      "None of the 5 films you've watched is in Animated and from Cannes (In Competition).",
    );
  });
});

describe("the Watched view", () => {
  it("sorts by the results only, and ignores the filters on notes and stars", () => {
    expect(parseWatchQuery({ view: "watched" })).toEqual({ view: "watched", sort: "stage", all: false });
    expect(parseWatchQuery({ view: "watched", sort: "mine" }).sort).toBe("stage");
    expect(parseWatchQuery({ view: "watched", sort: "average", platform: "none", release: "out", starred: "1", category: "picture", festival: "berlin" })).toEqual({
      view: "watched", sort: "average", all: false, category: "picture", festival: "berlin",
    });
    expect(parseWatchQuery({ view: "other" })).toEqual({ sort: "release", all: false });
  });

  it("stays in the address, through Clear filters too", () => {
    const state = parseWatchQuery({ view: "watched", festival: "cannes" });
    expect(watchHref(state)).toBe("/watch-list?view=watched&festival=cannes");
    expect(watchHref({ ...state, sort: "average" })).toBe("/watch-list?view=watched&sort=average&festival=cannes");
    expect(watchHref(clearWatchFilters(state))).toBe("/watch-list?view=watched");
  });

  it("switches with the shared filters, and a sort both views have", () => {
    const toWatch = parseWatchQuery({ sort: "average", festival: "cannes", platform: "none", starred: "1", all: "1" });
    expect(watchHref(switchWatchView(toWatch, "watched"))).toBe("/watch-list?view=watched&sort=average&festival=cannes");
    expect(watchHref(switchWatchView(parseWatchQuery({}), "watched"))).toBe("/watch-list?view=watched");
    expect(watchHref(switchWatchView(parseWatchQuery({ sort: "mine" }), "watched"))).toBe("/watch-list?view=watched");
    // The Watched view's own default isn't carried back as a choice.
    expect(watchHref(switchWatchView(parseWatchQuery({ view: "watched" }), undefined))).toBe("/watch-list");
    expect(watchHref(switchWatchView(parseWatchQuery({ view: "watched", sort: "chance" }), undefined))).toBe("/watch-list?sort=chance");
  });
});

describe("release sort and filters", () => {
  const today = "2026-11-11";
  const wanted = (title: string, releaseOn: string | null, platform: string | null, releaseTentative = false): WantedFilm => ({
    ...film(title, null, 0, null), wantRank: null, releaseOn, platform, releaseTentative, queueRank: null,
    favorite: false, markVersion: "1",
  });
  const films = [
    wanted("No note", null, null), wanted("Z coming", "2026-12-12", "Netflix", true),
    wanted("Today", today, "Cinépolis"), wanted("TBD", null, "Netflix"),
    wanted("Past", "2020-01-01", null), wanted("A coming", "2026-12-12", "netflix"),
  ];
  const base = { sort: "release", all: false } as const;

  it("reads combined addresses, canonicalizes known platforms, ignores unknowns and uses the first repeated value", () => {
    const state = parseWatchQuery({ sort: "release", all: "1", platform: ["CINEPOLIS", "Netflix"], release: ["coming", "out"] }, ["Cinépolis", "Netflix"]);
    expect(state).toEqual({ sort: "release", all: true, platform: "Cinépolis", release: "coming" });
    expect(parseWatchQuery({ sort: "bad", platform: "unknown", release: "bad" }, ["Netflix"])).toEqual(base);
    expect(parseWatchQuery({ platform: "none", release: "tbd" })).toEqual({ ...base, platform: "none", release: "tbd" });
    expect(watchHref(state)).toBe("/watch-list?all=1&platform=Cin%C3%A9polis&release=coming");
    expect(watchHref(clearWatchFilters(state))).toBe("/watch-list?all=1");
    expect(hasWatchFilters(state)).toBe(true);
    expect(hasWatchFilters(base)).toBe(false);
  });

  it("orders dated films earliest first, then TBD, then no note, with title ties and tentative dates included", () => {
    const before = titles(films);
    expect(titles(sortWanted(films, "release"))).toEqual(["Past", "Today", "A coming", "Z coming", "TBD", "No note"]);
    expect(titles(films)).toEqual(before);
    const season = [film("Submitted", "submitted", 0, null), film("Winner", "won", 1, null)];
    expect(titles(sortWatchList(season, "release"))).toEqual(["Winner", "Submitted"]);
  });

  it("filters by date including today in Jakarta, by platform ignoring accents/case, and combines both", () => {
    expect(titles(filterWanted(films, { ...base, release: "out" }, today))).toEqual(["Today", "Past"]);
    expect(titles(filterWanted(films, { ...base, release: "coming" }, today))).toEqual(["Z coming", "A coming"]);
    expect(titles(filterWanted(films, { ...base, release: "tbd" }, today))).toEqual(["No note", "TBD"]);
    expect(titles(filterWanted(films, { ...base, platform: "CINEPOLIS" }, today))).toEqual(["Today"]);
    expect(titles(filterWanted(films, { ...base, platform: "none" }, today))).toEqual(["No note", "Past"]);
    expect(titles(filterWanted(films, { ...base, platform: "NETFLIX", release: "coming" }, today))).toEqual(["Z coming", "A coming"]);
    expect(filterWanted(films, { ...base, platform: "Netflix", release: "out" }, today)).toEqual([]);
    expect(filterWanted(films, base, today)).toEqual(films);
  });

  it("keeps the latest spelling once and sorts platform choices A–Z", () => {
    expect(watchPlatforms(["CINÉPOLIS", "Netflix", "cinépolis", "netflix", "Apple TV+", " "])).toEqual(["Apple TV+", "CINÉPOLIS", "Netflix"]);
  });

  it("matches stars with notes and keeps the queue's order only without Platform or Release", () => {
    const favorites = films.map((film, index) => ({ ...film, favorite: index === 0 || index === 5 }));
    const starred = { ...base, starred: true };
    expect(titles(filterWanted(favorites, starred, today))).toEqual(["No note", "A coming"]);
    expect(titles(filterWanted(favorites, { ...starred, platform: "NETFLIX", release: "coming" }, today))).toEqual(["A coming"]);
    expect(filterWanted(favorites, { ...starred, platform: "Netflix", release: "out" }, today)).toEqual([]);
    expect(titles(filterQueue(favorites, base))).toEqual(titles(favorites));
    expect(titles(filterQueue(favorites, starred))).toEqual(["No note", "A coming"]);
    expect(filterQueue(films, starred)).toEqual([]);
    expect(filterQueue(favorites, { ...starred, platform: "Netflix" })).toEqual([]);
    expect(filterQueue(favorites, { ...starred, release: "coming" })).toEqual([]);
  });

  it("words filtered counts and the no-match explanation including missing notes", () => {
    expect(wantedCount(3, 12, true)).toBe("3 of 12 films");
    expect(wantedCount(0, 1, true)).toBe("0 of 1 film");
    expect(wantedCount(1204, 1204, false)).toBe("1,204 films");
    expect(noWatchMatches(12, { ...base, platform: "MUBI", release: "out" })).toBe("None of the 12 films you want to watch is on MUBI and out now.");
    expect(noWatchMatches(3, { ...base, platform: "none", release: "tbd" })).toContain("with no platform and still TBD");
    expect(noWatchMatches(3, { ...base, release: "coming" })).toContain("is coming.");
    expect(noWatchMatches(12, { ...base, starred: true, platform: "Netflix" })).toBe("None of the 12 films you want to watch is starred and on Netflix.");
  });
});

describe("sorting", () => {
  const films = [
    film("Quiet", "submitted", 0, 70),
    film("Bold", "nominated", 3, null),
    film("Alpha", "nominated", 5, 80),
    film("Zed", "won", 1, 60),
    film("Loose", null, 0, null),
    film("Short", "shortlisted", 1, 90),
  ];

  it("by stage: furthest first, then nominations, then title; no result last", () => {
    expect(titles(sortWatchList(films, "stage"))).toEqual(["Zed", "Alpha", "Bold", "Short", "Quiet", "Loose"]);
  });

  it("by my order: the season follows the stage, Want to watch keeps the order it came in", () => {
    expect(titles(sortWatchList(films, "mine"))).toEqual(["Zed", "Alpha", "Bold", "Short", "Quiet", "Loose"]);
    expect(titles(sortWanted(films, "mine"))).toEqual(titles(films));
    expect(titles(sortWanted(films, "stage"))).toEqual(["Zed", "Alpha", "Bold", "Short", "Quiet", "Loose"]);
  });

  it("by nominations: most first, then stage, then title", () => {
    expect(titles(sortWatchList(films, "nominations"))).toEqual(["Alpha", "Bold", "Zed", "Short", "Quiet", "Loose"]);
  });

  it("by average: highest first, no scores last by title", () => {
    expect(titles(sortWatchList(films, "average"))).toEqual(["Short", "Alpha", "Quiet", "Zed", "Bold", "Loose"]);
  });

  it("does not change the list it is given", () => {
    const before = titles(films);
    sortWatchList(films, "average");
    expect(titles(films)).toEqual(before);
  });
});

describe("my order", () => {
  it("moves one item and keeps the rest in order", () => {
    expect(moveItem([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4]);
    expect(moveItem([1, 2, 3, 4], 3, 0)).toEqual([4, 1, 2, 3]);
    expect(moveItem([1, 2, 3, 4], 1, 2)).toEqual([1, 3, 2, 4]);
  });

  it("leaves the list as it was for no move or a place out of range, and never changes the original", () => {
    const list = [1, 2, 3];
    expect(moveItem(list, 1, 1)).toEqual([1, 2, 3]);
    expect(moveItem(list, -1, 1)).toEqual([1, 2, 3]);
    expect(moveItem(list, 0, 3)).toEqual([1, 2, 3]);
    expect(moveItem(list, 2, 0)).not.toBe(list);
    expect(list).toEqual([1, 2, 3]);
  });

  it("saves only the films still wanted, in the rows' order; an unknown mark counts as wanted", () => {
    const marks = new Map<number, boolean>([
      [10, true],
      [20, false],
      [30, true],
    ]);
    expect(orderToSave([30, 20, 10, 40], (id) => marks.get(id))).toEqual([30, 10, 40]);
    expect(orderToSave([], () => true)).toEqual([]);
  });

  it("words the moves for the live region from the first place as 1", () => {
    expect(positionText(0, 4)).toBe("position 1 of 4");
    expect(reorderWords.lifted("Hamnet", 0, 4)).toBe("Picked up Hamnet. Position 1 of 4.");
    expect(reorderWords.moved("Hamnet", 1, 4)).toBe("Moved Hamnet to position 2 of 4");
    expect(reorderWords.dropped("Hamnet", 3, 4)).toBe("Dropped Hamnet at position 4 of 4.");
    expect(reorderWords.cancelled("Hamnet", 0, 4)).toBe("Moving cancelled. Hamnet is back at position 1 of 4.");
  });
});

describe("releaseLine", () => {
  const today = "2026-10-25";
  const words = (releaseOn: string | null, platform: string | null) => releaseLineText(releaseLine({ releaseOn, platform }, today));

  it("reads a date still to come with its day, month and year", () => {
    expect(words("2026-12-12", "Netflix")).toBe("12 Dec 2026 · Netflix");
    expect(releaseLine({ releaseOn: "2026-12-12", platform: "Netflix" }, today).kind).toBe("coming");
  });

  it("reads a date that has passed as Out, with the year only when it isn't this year", () => {
    expect(words("2026-10-03", "Cinema XXI")).toBe("Out 3 Oct · Cinema XXI");
    expect(words("2025-11-03", "Cinema XXI")).toBe("Out 3 Nov 2025 · Cinema XXI");
    expect(releaseLine({ releaseOn: "2026-10-03", platform: null }, today).kind).toBe("out");
  });

  it("counts today as out and tomorrow as to come", () => {
    expect(words("2026-10-25", null)).toBe("Out 25 Oct");
    expect(words("2026-10-26", null)).toBe("26 Oct 2026");
  });

  it("reads no date as TBD when there is a platform", () => {
    expect(words(null, "Netflix")).toBe("TBD · Netflix");
    expect(releaseLine({ releaseOn: null, platform: "Netflix" }, today).kind).toBe("tbd");
  });

  it("reads a date with no platform as the date alone", () => {
    expect(words("2026-12-12", null)).toBe("12 Dec 2026");
    expect(words("2026-12-12", "  ")).toBe("12 Dec 2026");
  });

  it("invites a date when both are empty", () => {
    expect(words(null, null)).toBe("Add release date");
    expect(releaseLine({ releaseOn: null, platform: "" }, today).kind).toBe("empty");
  });

  it("marks tentative dates in the same words used by the visible and accessible release line", () => {
    for (const [releaseOn, platform, expected] of [
      ["2026-12-12", "Netflix", "12 Dec 2026, tentative · Netflix"],
      ["2026-10-03", "Cinema XXI", "Out 3 Oct, tentative · Cinema XXI"],
      ["2026-10-25", null, "Out 25 Oct, tentative"],
      ["2025-10-03", null, "Out 3 Oct 2025, tentative"],
      [null, "Netflix", "TBD · Netflix"],
      [null, null, "Add release date"],
    ]) {
      expect(releaseLineText(releaseLine({ releaseOn, platform, releaseTentative: true }, today))).toBe(expected);
    }
    expect(releaseLineText(releaseLine({ releaseOn: "2026-12-12", platform: "Netflix", releaseTentative: false }, today))).toBe("12 Dec 2026 · Netflix");
  });

  it("takes today from Jakarta's calendar", () => {
    // 20:00 UTC on 24 Oct is already 25 Oct in Jakarta (UTC+7).
    expect(todayInJakarta(new Date("2026-10-24T20:00:00Z"))).toBe("2026-10-25");
    expect(todayInJakarta(new Date("2026-10-24T16:59:00Z"))).toBe("2026-10-24");
  });
});

describe("platformOptions", () => {
  it("lists the earlier platforms first, then the usual ones not already used", () => {
    const { used, suggestions } = platformOptions("", ["Cinema XXI", "Netflix"]);
    expect(used).toEqual(["Cinema XXI", "Netflix"]);
    expect(suggestions).not.toContain("Netflix");
    expect(suggestions).not.toContain("Cinema XXI");
    expect(suggestions.slice(0, 3)).toEqual(["Prime Video", "Disney+ Hotstar", "Apple TV+"]);
  });

  it("filters by the typed text, ignoring case and accents", () => {
    expect(platformOptions("c", ["Cinema XXI", "Netflix"])).toEqual({
      used: ["Cinema XXI"],
      suggestions: ["Catchplay+", "CGV", "Cinépolis"],
    });
    expect(platformOptions("CINEPO", []).suggestions).toEqual(["Cinépolis"]);
    expect(platformOptions("zzz", ["Netflix"])).toEqual({
      used: [],
      suggestions: [],
    });
  });

  it("shows an earlier platform once, whatever its case, and drops blanks", () => {
    expect(platformOptions("", ["netflix", "Netflix", "  ", "Local cinema"]).used).toEqual(["netflix", "Local cinema"]);
  });
});
