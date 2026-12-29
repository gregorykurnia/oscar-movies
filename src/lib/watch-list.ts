// The Watch list's address and sorts (guide §8.3, plan §4): `?sort=` and `?all=1` are read from the
// address; the lists are sorted here. Pure, so the address and the sorts are unit tested.
import type { StagedFilm, WantedFilm } from "@/data/watch-list";
import { LINEUP_FESTIVAL_NAMES, LINEUP_FESTIVALS } from "@/lib/lineup";
import { RACE_CATEGORIES, type RaceCategory } from "@/lib/race";
import { matchRange, normalizeQuery } from "@/lib/search";
import { compareOutcome } from "@/lib/stage";

export const WATCH_SORTS = ["mine", "stage", "chance", "nominations", "average", "release"] as const;
export type WatchSort = (typeof WATCH_SORTS)[number];

export const WATCH_SORT_LABELS: Record<WatchSort, string> = {
  mine: "My order",
  stage: "Oscar stage",
  chance: "% chance",
  nominations: "Nominations",
  average: "Average score",
  release: "Release date",
};

// Release date unless the address picks another sort (owner, 2026-11-13); My order is `?sort=mine`.
const DEFAULT_SORT: WatchSort = "release";

// The Watched view has no release dates or order of its own, so it sorts by the results only.
export const WATCHED_SORTS = ["stage", "chance", "nominations", "average"] as const satisfies readonly WatchSort[];

const sortsOf = (view: WatchQuery["view"]): readonly WatchSort[] => (view === "watched" ? WATCHED_SORTS : WATCH_SORTS);
const defaultSort = (view: WatchQuery["view"]): WatchSort => (view === "watched" ? "stage" : DEFAULT_SORT);

/** The season section shows this many films until "Show all". */
export const SEASON_LIMIT = 20;

export const RELEASE_FILTERS = ["out", "coming", "tbd"] as const;
export type ReleaseFilter = (typeof RELEASE_FILTERS)[number];
export const RELEASE_FILTER_LABELS: Record<ReleaseFilter, string> = { out: "Out now", coming: "Coming", tbd: "TBD" };
export type WatchQuery = {
  /** The films already watched, instead of the lists to watch. */
  view?: "watched";
  sort: WatchSort;
  all: boolean;
  category?: RaceCategory;
  /** The slug of the festival a film first played at. */
  festival?: string;
  /** A section of that festival, by name; only with `festival`. */
  section?: string;
  platform?: string;
  release?: ReleaseFilter;
  starred?: boolean;
};

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * The address's view, sort, filters and "show all". Unknown values are ignored, as are a section
 * none of `films` played in and, in the Watched view, the filters on release notes and stars.
 */
export function parseWatchQuery(params: SearchParams, platforms: readonly string[] = [], films: readonly DebutFilm[] = []): WatchQuery {
  const view = parseWatchView(params);
  const sort = sortsOf(view).find((s) => s === [params.sort].flat()[0]) ?? defaultSort(view);
  const festival = LINEUP_FESTIVALS.find((slug) => slug === [params.festival].flat()[0]);
  const rawSection = [params.section].flat()[0];
  const section = festival && rawSection ? festivalSections(films, festival).find((name) => normalizeQuery(name) === normalizeQuery(rawSection)) : undefined;
  const category = RACE_CATEGORIES.find((c) => c.slug === [params.category].flat()[0])?.slug;
  const rawPlatform = [params.platform].flat()[0];
  const platform = rawPlatform === "none" ? "none" : platforms.find((name) => normalizeQuery(name) === normalizeQuery(rawPlatform ?? ""));
  const release = RELEASE_FILTERS.find((value) => value === [params.release].flat()[0]);
  const shared = {
    ...(view ? { view } : {}),
    sort,
    all: [params.all].flat()[0] === "1",
    ...(category ? { category } : {}),
    ...(festival ? { festival } : {}),
    ...(section ? { section } : {}),
  };
  if (view) return shared;
  return {
    ...shared,
    ...(platform ? { platform } : {}),
    ...(release ? { release } : {}),
    ...(params.starred === "1" ? { starred: true } : {}),
  };
}

export const parseWatchView = (params: SearchParams): WatchQuery["view"] => ([params.view].flat()[0] === "watched" ? "watched" : undefined);

/** The other view, keeping the filters both have. A sort the other view lacks, or this view's default, becomes its default. */
export function switchWatchView({ view, sort, category, festival, section }: WatchQuery, to: WatchQuery["view"]): WatchQuery {
  const keep = sort !== defaultSort(view) && sortsOf(to).includes(sort);
  return { view: to, sort: keep ? sort : defaultSort(to), all: false, category, festival, section };
}

/** The Watch list URL, leaving default values out of the query. */
export function watchHref({ view, sort, all, category, festival, section, platform, release, starred }: WatchQuery): string {
  const params = new URLSearchParams();
  if (view) params.set("view", view);
  if (sort !== defaultSort(view)) params.set("sort", sort);
  if (all) params.set("all", "1");
  if (category) params.set("category", category);
  if (festival) params.set("festival", festival);
  if (festival && section) params.set("section", section);
  if (platform) params.set("platform", platform);
  if (release) params.set("release", release);
  if (starred) params.set("starred", "1");
  const query = params.toString();
  return `/watch-list${query ? `?${query}` : ""}`;
}

/** A film with no Oscar result at all ranks below every stage. */
const stageRank = (f: StagedFilm) => (f.stage === null ? -1 : compareOutcome(f.stage, "submitted"));
const byTitle = (a: StagedFilm, b: StagedFilm) => a.film.title.localeCompare(b.film.title, "en") || a.film.id - b.film.id;

const COMPARE: Record<WatchSort, (a: StagedFilm, b: StagedFilm) => number> = {
  // Season films have no release notes: retain Oscar-stage order.
  release: (a, b) => stageRank(b) - stageRank(a) || b.nominations - a.nominations || byTitle(a, b),
  // The owner's order is the order the data comes in (Want to watch); the season section, which has
  // no order of its own, follows the Oscar stage under it.
  mine: (a, b) => stageRank(b) - stageRank(a) || b.nominations - a.nominations || byTitle(a, b),
  // Furthest first (won, nominated, shortlisted, …), then most nominations.
  stage: (a, b) => stageRank(b) - stageRank(a) || b.nominations - a.nominations || byTitle(a, b),
  // Best chance to win first (the live season's prediction, best category); a film with none last.
  chance: (a, b) => {
    const x = a.chance;
    const y = b.chance;
    if (x === y) return stageRank(b) - stageRank(a) || byTitle(a, b);
    if (x === null) return 1;
    if (y === null) return -1;
    return y - x || stageRank(b) - stageRank(a) || byTitle(a, b);
  },
  // Most nominations first, then furthest stage.
  nominations: (a, b) => b.nominations - a.nominations || stageRank(b) - stageRank(a) || byTitle(a, b),
  // Highest average first; films with no scores last.
  average: (a, b) => {
    const x = a.film.scores.average;
    const y = b.film.scores.average;
    if (x === y) return byTitle(a, b);
    if (x === null) return 1;
    if (y === null) return -1;
    return y - x || byTitle(a, b);
  },
};

/** A new list in the sort's order. */
export function sortWatchList<F extends StagedFilm>(films: F[], sort: WatchSort): F[] {
  return [...films].sort(COMPARE[sort]);
}

/** Want to watch keeps the owner's order (as it comes) under "My order", and follows the sort otherwise. */
export function sortWanted<F extends StagedFilm & Partial<ReleaseNote>>(films: F[], sort: WatchSort): F[] {
  if (sort === "release") {
    const group = (film: F) => film.releaseOn ? 0 : film.platform?.trim() ? 1 : 2;
    return [...films].sort((a, b) => group(a) - group(b) || (a.releaseOn ?? "").localeCompare(b.releaseOn ?? "") || byTitle(a, b));
  }
  return sort === "mine" ? [...films] : sortWatchList(films, sort);
}

type ReleaseNote = Pick<WantedFilm, "releaseOn" | "platform">;

/** Names arrive newest first; keep that spelling, deduplicate, then display A–Z. */
export function watchPlatforms(names: readonly string[]): string[] {
  const seen = new Set<string>();
  return names.map((name) => name.trim()).filter((name) => {
    const key = normalizeQuery(name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => normalizeQuery(a).localeCompare(normalizeQuery(b), "en"));
}

export const hasWatchFilters = (state: WatchQuery) => Boolean(state.category || state.festival || state.platform || state.release || state.starred);
export const clearWatchFilters = ({ view, sort, all }: WatchQuery): WatchQuery => ({ ...(view ? { view } : {}), sort, all });

const categoryName = (slug: RaceCategory) => RACE_CATEGORIES.find((c) => c.slug === slug)!.name;

type CategoryFilm = Pick<StagedFilm, "categories" | "submittedBy">;

/** The films in a category (all without one). A film a country submitted counts as International. */
export function filterCategory<F extends CategoryFilm>(films: F[], category: RaceCategory | undefined): F[] {
  if (!category) return films;
  return films.filter((film) => film.categories.includes(categoryName(category)) || (category === "international" && film.submittedBy !== null));
}

type DebutFilm = Pick<StagedFilm, "debut">;

/** A row's festival line: "Cannes 2026 · In Competition"; null for a film in no lineup. */
export const debutText = (debut: StagedFilm["debut"]): string | null =>
  debut && `${LINEUP_FESTIVAL_NAMES[debut.festival] ?? debut.festival} ${debut.year} · ${debut.section}`;

/** The sections these films first played in at a festival, each name once, in programme order. */
export function festivalSections(films: readonly DebutFilm[], festival: string): string[] {
  const order = new Map<string, number>();
  for (const { debut } of films) {
    if (debut?.festival !== festival) continue;
    order.set(debut.section, Math.min(debut.sectionOrder, order.get(debut.section) ?? Infinity));
  }
  return [...order].sort(([a, x], [b, y]) => x - y || a.localeCompare(b, "en")).map(([name]) => name);
}

/** The films in the address's category that first played at its festival and section: the filters every list has. */
export function filterFilms<F extends CategoryFilm & DebutFilm>(films: F[], { category, festival, section }: Pick<WatchQuery, "category" | "festival" | "section">): F[] {
  const matches = filterCategory(films, category);
  return festival ? matches.filter(({ debut }) => debut?.festival === festival && (!section || debut.section === section)) : matches;
}

/** Filter notes without changing their order. No date (including no note) counts as TBD. */
export function filterWanted<F extends ReleaseNote & CategoryFilm & DebutFilm & Pick<WantedFilm, "favorite">>(films: F[], state: WatchQuery, today: string): F[] {
  const { platform, release, starred } = state;
  return filterFilms(films, state).filter((film) => {
    const onPlatform = !platform || (platform === "none" ? !film.platform?.trim() : normalizeQuery(film.platform ?? "") === normalizeQuery(platform));
    const inRelease = !release || (release === "tbd" ? !film.releaseOn : Boolean(film.releaseOn && (release === "out" ? film.releaseOn <= today : film.releaseOn > today)));
    return onPlatform && inRelease && (!starred || film.favorite);
  });
}

/** Platform and Release hide the queue. Category, Festival and Starred keep their matches in the owner's order. */
export function filterQueue<F extends CategoryFilm & DebutFilm & Pick<WantedFilm, "favorite">>(films: F[], state: WatchQuery): F[] {
  const { platform, release, starred } = state;
  if (platform || release) return [];
  const matches = filterFilms(films, state);
  return starred ? matches.filter((film) => film.favorite) : matches;
}

export const wantedCount = (shown: number, total: number, filtered: boolean) =>
  `${shown.toLocaleString("en-US")}${filtered ? ` of ${total.toLocaleString("en-US")}` : ""} ${total === 1 ? "film" : "films"}`;

export function noWatchMatches(total: number, { view, category, festival, section, platform, release, starred }: WatchQuery): string {
  const on = platform === "none" ? "with no platform" : platform ? `on ${platform}` : "";
  const when = release === "out" ? "out now" : release === "coming" ? "coming" : release === "tbd" ? "still TBD" : "";
  const from = festival && `from ${LINEUP_FESTIVAL_NAMES[festival]}${section ? ` (${section})` : ""}`;
  return `None of the ${wantedCount(total, total, false)} ${view ? "you've watched" : "you want to watch"} is ${[starred && "starred", category && `in ${categoryName(category)}`, from, on, when].filter(Boolean).join(" and ")}.`;
}

// "My order" (guide §8.3, task 7.9): the drag order's helpers, kept pure so they're unit tested.

/** A new list with the item at `from` moved to `to` (indexes before the move). Out of range: unchanged. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * The order to save, top first: the rows' films that are still wanted. A film unmarked during the
 * visit keeps its row until the next visit but no longer has a place (`wanted` says false); an
 * unknown mark (`undefined`, the marks not read yet) counts as wanted.
 */
export function orderToSave(ids: readonly number[], wanted: (id: number) => boolean | undefined): number[] {
  return ids.filter((id) => wanted(id) !== false);
}

/** "position 2 of 4" (index from 0). */
export const positionText = (index: number, total: number) => `position ${index + 1} of ${total}`;

/** The live region's words as a film is lifted, moved, dropped or put back by the keyboard or a pointer. */
export const reorderWords = {
  lifted: (title: string, index: number, total: number) => `Picked up ${title}. ${capitalise(positionText(index, total))}.`,
  moved: (title: string, index: number, total: number) => `Moved ${title} to ${positionText(index, total)}`,
  dropped: (title: string, index: number, total: number) => `Dropped ${title} at ${positionText(index, total)}.`,
  cancelled: (title: string, index: number, total: number) => `Moving cancelled. ${title} is back at ${positionText(index, total)}.`,
};

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Release notes (guide §8.3, task 7.10): the release line's words and the platform field's suggestions.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The release line's parts: `date` is strong (ink 500) when it is a real date; `platform` follows muted. */
export type ReleaseLine = {
  kind: "empty" | "tbd" | "coming" | "out";
  /** "12 Dec 2026", "Out 3 Oct", "TBD", or "Add release date" when both fields are empty. */
  date: string;
  tentative: boolean;
  platform: string | null;
};

/** Today's date in Indonesia (`YYYY-MM-DD`), where the owner watches: the day a release turns "Out". */
export function todayInJakarta(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** "3 Oct" or "3 Oct 2026" from `YYYY-MM-DD`, without going through a time zone. */
function dayMonth(iso: string, withYear: boolean): string {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]}${withYear ? ` ${year}` : ""}`;
}

/**
 * The words on a Want to watch row's release button. A date still to come reads "12 Dec 2026"; once
 * it has come (today counts) "Out 3 Oct", with the year only when it isn't this year; no date is
 * "TBD"; nothing at all is "Add release date". `today` is `YYYY-MM-DD` (`todayInJakarta`).
 */
export function releaseLine({ releaseOn, platform, releaseTentative = false }: { releaseOn: string | null; platform: string | null; releaseTentative?: boolean }, today: string): ReleaseLine {
  const place = platform?.trim() || null;
  if (!releaseOn)
    return place ? { kind: "tbd", date: "TBD", tentative: false, platform: place } : { kind: "empty", date: "Add release date", tentative: false, platform: null };
  if (releaseOn > today) return { kind: "coming", date: dayMonth(releaseOn, true), tentative: releaseTentative, platform: place };
  return {
    kind: "out",
    date: `Out ${dayMonth(releaseOn, releaseOn.slice(0, 4) !== today.slice(0, 4))}`,
    tentative: releaseTentative,
    platform: place,
  };
}

/** The line as one string ("Out 3 Nov · Cinema XXI"). */
export const releaseLineText = ({ date, tentative, platform }: ReleaseLine) => `${date}${tentative ? ", tentative" : ""}${platform ? ` · ${platform}` : ""}`;

/** The platforms offered after the owner's own, in the guide's order. */
export const PLATFORM_SUGGESTIONS = [
  "Netflix",
  "Prime Video",
  "Disney+ Hotstar",
  "Apple TV+",
  "HBO Max",
  "Vidio",
  "MUBI",
  "Catchplay+",
  "KlikFilm",
  "Cinema XXI",
  "CGV",
  "Cinépolis",
];

/** Most "Used before" platforms offered at once. */
export const USED_PLATFORMS_LIMIT = 8;

export type PlatformOptions = { used: string[]; suggestions: string[] };

/**
 * The platform field's list for the text typed so far: the owner's earlier platforms (newest first,
 * as given), then the usual ones they haven't used; case and accents ignored. A suggestion the owner
 * has used moves up to "Used before" rather than showing twice.
 */
export function platformOptions(text: string, used: readonly string[]): PlatformOptions {
  const query = normalizeQuery(text);
  const matches = (name: string) => query === "" || matchRange(name, query) !== null;
  const key = (name: string) => normalizeQuery(name);
  const seen = new Set<string>();
  const earlier = used.filter((name) => {
    const k = key(name);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return {
    used: earlier.filter(matches).slice(0, USED_PLATFORMS_LIMIT),
    suggestions: PLATFORM_SUGGESTIONS.filter((name) => !seen.has(key(name)) && matches(name)),
  };
}
