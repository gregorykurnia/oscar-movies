// The marks and the watch list (plan §5.1, product plan §3.13). Marks change any time, so
// nothing that reads them is cached: `getMarks` feeds the layout's `MarksProvider`, and the
// watch list reads them per request (unmarking a film drops it on the next visit). A season's
// films don't depend on the marks and are cached like the other award queries.
import { and, asc, eq, or, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb } from "@/db";
import { awardCategories, awards, editions, marks, movies, predictions, results } from "@/db/schema";
import type { Stage } from "@/components/stage-pill/StagePill";
import { submittingCountry } from "@/lib/flags";
import { RACE_CATEGORIES } from "@/lib/race";
import { oscarStage, type Outcome } from "@/lib/stage";
import { filmColumns, toFilmRow, type FilmRowData, type ReadDb } from "./films";
import { markVersion } from "./marks";

export type Mark = { movieId: number; watched: boolean; want: boolean };

/** Where a film first played among the festivals with lineups (`debutColumn`). */
export type Debut = {
  /** The festival's slug ("cannes"). */
  festival: string;
  year: number;
  section: string;
  /** The section's place in that year's programme, from 1. */
  sectionOrder: number;
};

/** A film with its furthest Oscar stage, for lists sorted by stage or nominations. */
export type StagedFilm = {
  film: FilmRowData;
  /** Furthest Oscar outcome in any category (in that season, for season lists); null: none. */
  stage: Outcome | null;
  /** The pill for `stage`: International's eligible reads Not nominated (`oscarStage`). */
  pill: Stage | null;
  /** The Oscar categories it has results in ("Picture", "International"), in the race's order. */
  categories: string[];
  /** The country that submitted it for International Feature (upper-case ISO code, latest year); null: never submitted. */
  submittedBy: string | null;
  /** Its first festival and section; null: in no lineup the app has (2025 on). */
  debut: Debut | null;
  /** Oscar nominations (runner-up, nominated or won), one per category. */
  nominations: number;
  /** Its best chance to win (0–1) in the live season's prediction, any category; null: none stored. */
  chance: number | null;
};

/** A wanted film with the owner's order, release notes and star. */
export type WantedFilm = StagedFilm & {
  /** Its place in the owner's order (1 = top); null only for a film restored from an old backup. */
  wantRank: number | null;
  /** `YYYY-MM-DD`, the first date the owner can watch it; null = TBD. */
  releaseOn: string | null;
  /** False for dates saved before Phase 10 and for TBD. */
  releaseTentative: boolean;
  platform: string | null;
  /** Its place in the Watch queue (1 = top); null when it isn't queued. */
  queueRank: number | null;
  favorite: boolean;
  /** The version of the mark read with the star, for guarding saves and retries. */
  markVersion: string;
};

export type WatchList = {
  /** The Watch queue: wanted films the owner knows are really out, in their order. */
  queue: WantedFilm[];
  /** The other films marked want to watch, from any year, in the owner's order. */
  want: WantedFilm[];
  /** The season's films not watched and not already in `want`. */
  unwatched: StagedFilm[];
};

/** Every non-empty mark (a few hundred rows at most). */
export async function queryMarks(db: ReadDb): Promise<Mark[]> {
  return db
    .select({ movieId: marks.movieId, watched: marks.watched, want: marks.want })
    .from(marks)
    .where(or(eq(marks.watched, true), eq(marks.want, true)))
    .orderBy(asc(marks.movieId));
}

/** The marks, read fresh on every request (never cached). */
export async function getMarks(): Promise<Mark[]> {
  return queryMarks(getDb());
}

/**
 * Per film: its furthest Oscar outcome, nominations and categories, in one
 * year or all. `eligibleOnlyInternational`: every `eligible` result is International's, so a
 * furthest stage of eligible reads Not nominated.
 */
function oscarSummary(db: ReadDb, year?: number) {
  return db
    .select({
      movieId: results.movieId,
      // Postgres orders an enum by its declaration: submitted … won.
      stage: sql<Outcome>`max(${results.outcome})`.as("stage"),
      nominations:
        sql<number>`(count(*) filter (where ${results.outcome} in ('runner_up', 'nominated', 'won')))::int`.as(
          "nominations",
        ),
      categories: sql<string>`string_agg(distinct ${awardCategories.oscarCategory}::text, ',')`.as("categories"),
      eligibleOnlyInternational:
        sql<boolean>`bool_and(${results.outcome} <> 'eligible' or ${awardCategories.oscarCategory} = 'international')`.as(
          "eligible_only_international",
        ),
    })
    .from(results)
    .innerJoin(editions, eq(editions.id, results.editionId))
    .innerJoin(awards, eq(awards.id, editions.awardId))
    .innerJoin(awardCategories, eq(awardCategories.id, results.categoryId))
    .where(and(eq(awards.kind, "oscars"), year === undefined ? undefined : eq(editions.year, year)))
    .groupBy(results.movieId)
    .as("oscar_summary");
}

/**
 * The film's first festival screening: the earliest year, then the season's calendar order
 * (Sundance, Berlin, Cannes, Venice, TIFF), then the section's place. A correlated subquery on
 * `movies`, like `submissionsColumn`, with its own aliases.
 */
const debutColumn = sql<Debut | null>`(
  select json_build_object('festival', deb_a.slug, 'year', deb_e.year, 'section', deb_s.section, 'sectionOrder', deb_s.section_order)
  from screenings deb_s
  join editions deb_e on deb_e.id = deb_s.edition_id
  join awards deb_a on deb_a.id = deb_e.award_id
  where deb_s.movie_id = ${movies.id}
  order by deb_e.year, deb_a.calendar_order, deb_s.section_order, deb_s.id
  limit 1
)`.as("debut");

/** A film row's columns plus its Oscar summary's and its first festival. */
function stagedColumns(summary: ReturnType<typeof oscarSummary>) {
  const { stage, nominations, categories, eligibleOnlyInternational } = summary;
  return { ...filmColumns, stage, nominations, categories, eligibleOnlyInternational, debut: debutColumn };
}

type StagedRow = Parameters<typeof toFilmRow>[0] & {
  stage: Outcome | null;
  nominations: number | null;
  categories: string | null;
  eligibleOnlyInternational: boolean | null;
  debut: Debut | null;
};

function toStagedFilm({ stage, nominations, categories, eligibleOnlyInternational, debut, ...film }: StagedRow): StagedFilm {
  const slugs = (categories ?? "").split(",");
  return {
    film: toFilmRow(film),
    stage,
    pill: stage ? oscarStage(stage, eligibleOnlyInternational ? "international" : null) : null,
    categories: RACE_CATEGORIES.filter((c) => slugs.includes(c.slug)).map((c) => c.name),
    submittedBy: submittingCountry(film.submissions ?? []),
    debut,
    nominations: nominations ?? 0,
    chance: null,
  };
}

/** Every film with an Oscar result in a season (any category, any stage), by title. */
export async function querySeasonFilms(db: ReadDb, year: number): Promise<StagedFilm[]> {
  const summary = oscarSummary(db, year);
  const rows = await db
    .select(stagedColumns(summary))
    .from(summary)
    .innerJoin(movies, eq(movies.id, summary.movieId))
    .orderBy(asc(movies.title), asc(movies.id));
  return rows.map(toStagedFilm);
}

/** Cached `querySeasonFilms`. */
export async function getSeasonFilms(year: number): Promise<StagedFilm[]> {
  "use cache";
  cacheTag("awards", "scores");
  cacheLife("max");
  return querySeasonFilms(getDb(), year);
}

/**
 * Films marked want to watch, with their furthest Oscar stage in any year and their order and
 * release notes, in the owner's order (unranked last, then by title).
 */
export async function queryWantedFilms(db: ReadDb): Promise<WantedFilm[]> {
  const summary = oscarSummary(db);
  const rows = await db
    .select({
      ...stagedColumns(summary),
      wantRank: marks.wantRank,
      releaseOn: marks.releaseOn,
      releaseTentative: marks.releaseTentative,
      platform: marks.platform,
      queueRank: marks.queueRank,
      favorite: marks.favorite,
      markVersion,
    })
    .from(marks)
    .innerJoin(movies, eq(movies.id, marks.movieId))
    .leftJoin(summary, eq(summary.movieId, movies.id))
    .where(eq(marks.want, true))
    .orderBy(sql`${marks.wantRank} asc nulls last`, asc(movies.title), asc(movies.id));
  return rows.map(({ wantRank, releaseOn, releaseTentative, platform, queueRank, favorite, markVersion, ...row }) => ({
    ...toStagedFilm(row),
    wantRank,
    releaseOn,
    releaseTentative,
    platform,
    queueRank,
    favorite,
    markVersion,
  }));
}

/** Films marked watched, from any year, with their furthest Oscar stage, by title. */
export async function queryWatchedFilms(db: ReadDb): Promise<StagedFilm[]> {
  const summary = oscarSummary(db);
  const rows = await db
    .select(stagedColumns(summary))
    .from(marks)
    .innerJoin(movies, eq(movies.id, marks.movieId))
    .leftJoin(summary, eq(summary.movieId, movies.id))
    .where(eq(marks.watched, true))
    .orderBy(asc(movies.title), asc(movies.id));
  return rows.map(toStagedFilm);
}

/** The watched films with their chances in the live season, read per request like the watch list. */
export async function getWatchedFilms(year: number): Promise<StagedFilm[]> {
  const [films, chances] = await Promise.all([queryWatchedFilms(getDb()), getLiveChances(year)]);
  return films.map((f) => ({ ...f, chance: chances[f.film.id] ?? null }));
}

/**
 * The platforms the owner has written on any film (wanted or not), the one used most recently
 * first, for the release editor's "Used before" list.
 */
export async function queryUsedPlatforms(db: ReadDb, wantedOnly = false): Promise<string[]> {
  const query = db
    .select({ platform: marks.platform })
    .from(marks)
    .where(and(sql`${marks.platform} is not null`, wantedOnly ? sql`${marks.want} and ${marks.queueRank} is null` : undefined))
    .groupBy(marks.platform)
    .orderBy(sql`max(${marks.updatedAt}) desc`, asc(marks.platform));
  const rows = await (wantedOnly ? query : query.limit(20));
  return rows.flatMap((r) => (r.platform ? [r.platform] : []));
}

/** The platforms used before, read per request (the marks change any time). */
export async function getUsedPlatforms(): Promise<string[]> {
  return queryUsedPlatforms(getDb());
}

/** All platforms on wanted films outside the Watch queue (the ones the filters narrow), newest spelling first, without the editor's limit. */
export async function getWantedPlatforms(): Promise<string[]> {
  return queryUsedPlatforms(getDb(), true);
}

/** Each film's best chance to win in a season's live prediction (its best category), by movie ID. */
export async function queryLiveChances(db: ReadDb, year: number): Promise<Record<number, number>> {
  const rows = await db
    .select({ movieId: predictions.movieId, pWin: sql<number>`max(${predictions.pWin})` })
    .from(predictions)
    .where(and(eq(predictions.year, year), eq(predictions.snapshot, "live")))
    .groupBy(predictions.movieId);
  return Object.fromEntries(rows.map((r) => [r.movieId, Number(r.pWin)]));
}

/** Cached `queryLiveChances`. */
export async function getLiveChances(year: number): Promise<Record<number, number>> {
  "use cache";
  cacheTag("awards");
  cacheLife("max");
  return queryLiveChances(getDb(), year);
}

/** The watch list's sections: the queue in its own order, the others for the page to sort. */
export function buildWatchList(
  wanted: WantedFilm[],
  season: StagedFilm[],
  allMarks: Mark[],
  chances: Record<number, number> = {},
): WatchList {
  const marked = new Set(allMarks.filter((m) => m.watched || m.want).map((m) => m.movieId));
  const withChance = <F extends StagedFilm>(f: F): F => ({ ...f, chance: chances[f.film.id] ?? null });
  const queue = wanted.filter((f) => f.queueRank !== null).sort((a, b) => a.queueRank! - b.queueRank!);
  return {
    queue: queue.map(withChance),
    want: wanted.filter((f) => f.queueRank === null).map(withChance),
    unwatched: season.filter((f) => !marked.has(f.film.id)).map(withChance),
  };
}

/** The watch list for a season, read per request (it depends on the marks). */
export async function getWatchList(year: number): Promise<WatchList> {
  const db = getDb();
  const [wanted, season, allMarks, chances] = await Promise.all([
    queryWantedFilms(db),
    getSeasonFilms(year),
    queryMarks(db),
    getLiveChances(year),
  ]);
  return buildWatchList(wanted, season, allMarks, chances);
}
