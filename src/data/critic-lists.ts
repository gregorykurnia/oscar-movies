import { and, desc, eq, lte, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb } from "@/db";
import { appMeta, criticListEntries as entries, criticLists as lists, movies } from "@/db/schema";
import { excludedKey, type CriticList, type Mention } from "@/lib/critic-lists";
import type { ListsFile } from "@/lib/data-files";
import { LIVE_YEAR } from "@/lib/years";
import { filmColumns, toFilmRow, type ReadDb } from "./films";

const source = { id: lists.id, outlet: lists.outlet, by: lists.by, url: lists.url, publishedOn: lists.publishedOn };

export async function queryLatestLists(db: ReadDb) {
  const [latest] = await db.select({ season: lists.season }).from(lists)
    .where(lte(lists.season, LIVE_YEAR)).orderBy(desc(lists.season)).limit(1);
  return latest?.season ?? LIVE_YEAR;
}

export async function getLatestLists() {
  "use cache";
  cacheLife("max");
  cacheTag("awards");
  return queryLatestLists(getDb());
}

export async function queryCriticLists(db: ReadDb, season: number) {
  const [rows, [meta]] = await Promise.all([
    db.select({ ...source, rank: entries.rank, film: filmColumns }).from(lists)
      .innerJoin(entries, eq(entries.listId, lists.id)).innerJoin(movies, eq(movies.id, entries.movieId))
      .where(eq(lists.season, season)).orderBy(desc(lists.publishedOn), lists.outlet, lists.by),
    db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, excludedKey(season))),
  ]);
  const grouped = new Map<number, CriticList>();
  for (const { film, rank, ...list } of rows) {
    const group: CriticList = grouped.get(list.id) ?? { ...list, entries: [] };
    group.entries.push({ film: toFilmRow(film), rank });
    grouped.set(list.id, group);
  }
  const excluded: ListsFile["excluded"] = meta ? JSON.parse(meta.value) : [];
  return { lists: [...grouped.values()], excluded };
}

export async function getCriticLists(season: number) {
  "use cache";
  cacheLife("max");
  cacheTag("awards", "scores");
  return queryCriticLists(getDb(), season);
}

/** Count every list in the season, even those which didn't name this movie. */
export async function queryMovieLists(db: ReadDb, movieId: number): Promise<Mention[]> {
  return db.select({
    ...source, season: lists.season, rank: entries.rank,
    total: sql<number>`(select count(*)::int from critic_lists season_lists where season_lists.season = ${lists.season})`,
  }).from(entries).innerJoin(lists, eq(entries.listId, lists.id))
    .where(and(eq(entries.movieId, movieId), lte(lists.season, LIVE_YEAR)));
}

export async function getMovieLists(movieId: number) {
  "use cache";
  cacheLife("max");
  cacheTag("awards");
  return queryMovieLists(getDb(), movieId);
}
