import type { FilmRowData } from "@/data/films";
import { formatScore } from "./format";
import { parseMarkFilter, type MarkFilter } from "./mark-filter";

export const excludedKey = (season: number) => `critic-lists-excluded:${season}`;

export type ListSource = { id: number; outlet: string; by: string; url: string; publishedOn: string };
export type CriticList = ListSource & { entries: { film: FilmRowData; rank: number | null }[] };
type Figures = { film: FilmRowData; points: number; lists: number; firsts: number; average: number | null };

export function byline({ outlet, by }: { outlet: string; by?: string }) {
  if (!by) return outlet;
  // A staff list or a whole-outlet poll reads as the outlet's own ("IndieWire poll"); a named
  // critic or a named poll ("Contributors' Poll") follows a comma.
  return by === "Staff" || by === "Poll" ? `${outlet} ${by.toLowerCase()}` : `${outlet}, ${by}`;
}

function averageRank(ranks: (number | null)[]) {
  const ranked = ranks.filter((rank) => rank !== null);
  return ranked.length < 5 ? null : ranked.reduce((sum, rank) => sum + rank, 0) / ranked.length;
}

/** The loader guarantees one entry per movie ID per list. Keep unrounded shares until display. */
export function listFigures(lists: CriticList[]): Figures[] {
  const films = new Map<number, { film: FilmRowData; points: number; ranks: (number | null)[] }>();
  for (const { entries } of lists) {
    for (const { film, rank } of entries) {
      const row = films.get(film.id) ?? { film, points: 0, ranks: [] };
      row.points += rank === null ? 55 / entries.length : 11 - rank;
      row.ranks.push(rank);
      films.set(film.id, row);
    }
  }
  return Array.from(films.values(), ({ film, points, ranks }) => ({
    film, points, lists: ranks.length, firsts: ranks.filter((rank) => rank === 1).length, average: averageRank(ranks),
  }));
}

export const SORTS = { points: "Points", lists: "Lists", average: "Average rank", firsts: "#1s" };
type Sort = keyof typeof SORTS;
export const sortKeys = Object.keys(SORTS) as Sort[];
export type ListsQuery = Record<string, string | string[] | undefined>;

export function parseListsQuery(params: ListsQuery) {
  return { sort: sortKeys.find((s) => params.sort === s) ?? "points", filter: parseMarkFilter(params) };
}

export function listsQuery(sort: Sort, filter: MarkFilter | null) {
  const query = new URLSearchParams();
  if (sort !== "points") query.set("sort", sort);
  if (filter) query.set("filter", filter);
  return query.size ? `?${query}` : "";
}

export function orderFigures(rows: Figures[], sort: Sort) {
  return [...rows].sort((a, b) => {
    if (sort === "average" && a.average !== b.average) return (a.average ?? Infinity) - (b.average ?? Infinity);
    if (sort === "firsts" && a.firsts !== b.firsts) return b.firsts - a.firsts;
    if (sort === "lists" && a.lists !== b.lists) return b.lists - a.lists;
    // Equal fractional totals can differ by floating-point noise.
    const points = b.points - a.points;
    if (Math.abs(points) > 1e-9) return points;
    return b.lists - a.lists || a.film.title.localeCompare(b.film.title, "en") || a.film.id - b.film.id;
  });
}

export const listCount = (n: number) => `${n} ${n === 1 ? "list" : "lists"}`;
export const rankLabel = (average: number | null) => formatScore(average, 1);

export function statsParts({ points, lists, average, firsts }: Figures) {
  const shown = Number(points.toFixed(1));
  return [
    `${shown} ${shown === 1 ? "point" : "points"}`,
    listCount(lists),
    average === null ? null : `avg rank ${rankLabel(average)}`,
    firsts ? `${firsts} #1${firsts === 1 ? "" : "s"}` : null,
  ].filter((part) => part !== null);
}

export type Mention = ListSource & { season: number; total: number; rank: number | null };

export function movieSeasons(mentions: Mention[]) {
  const seasons = new Map<number, Mention[]>();
  for (const item of mentions) {
    const rows = seasons.get(item.season) ?? [];
    rows.push(item);
    seasons.set(item.season, rows);
  }
  return Array.from(seasons, ([season, rows]) => ({
    season, total: rows[0].total, average: averageRank(rows.map((r) => r.rank)),
    rows: rows.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || byline(a).localeCompare(byline(b), "en")),
  })).sort((a, b) => b.season - a.season);
}
