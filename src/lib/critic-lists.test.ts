import { expect, it } from "vitest";
import type { FilmRowData } from "@/data/films";
import {
  byline, listFigures, listsQuery, movieSeasons, orderFigures, parseListsQuery, rankLabel, statsParts, type CriticList,
} from "./critic-lists";

const statsLine = (row: Parameters<typeof statsParts>[0]) => statsParts(row).join(" · ");
const film = (id: number, title = `Film ${id}`): FilmRowData => ({
  id, title, slug: `film-${id}`, year: 2025, countries: [], flag: null, originalTitle: null, originalLang: null,
  scores: { imdb: null, rt: null, mc: null, tmdb: null, lb: null, count: 0, average: null },
});
const source = { outlet: "Paper", by: "Staff", publishedOn: "2026-12-12", url: "https://example.org" };
const list = (id: number, ...entries: [number, number | null][]): CriticList => ({
  id, ...source, entries: entries.map(([movieId, rank]) => ({ film: film(movieId), rank })),
});
const unranked = list(8, ...Array.from({ length: 17 }, (_, i): [number, null] => [i + 1, null]));

it("gives both films at #10 a point and shares all 55 points across 17 unranked films", () => {
  const tied = list(1, [1, 10], [2, 10]);
  expect(listFigures([tied]).map(statsLine)).toEqual(["1 point · 1 list", "1 point · 1 list"]);
  const rows = listFigures([unranked, tied]);
  expect(rows).toHaveLength(17);
  expect(rows.reduce((sum, r) => sum + r.points, 0)).toBeCloseTo(57);
  expect(rows[0].points).toBeCloseTo(1 + 55 / 17);
  expect(statsLine(rows[0])).toBe("4.2 points · 2 lists");
  expect(statsLine(rows[16])).toBe("3.2 points · 1 list");
});

it("requires five ranked mentions, compares their averages lowest first, then uses points for the rest", () => {
  const lists = Array.from({ length: 5 }, (_, i) => list(i, [1, 4], [2, i === 0 ? 3 : 1]));
  for (const l of lists.slice(0, 4)) l.entries.push({ film: film(3), rank: 1 });
  const rows = listFigures([...lists, unranked]);
  const ids = (key: Parameters<typeof orderFigures>[1]) => orderFigures(rows, key).slice(0, 3).map((r) => r.film.id);
  expect(ids("average")).toEqual([2, 1, 3]);
  expect(ids("points")).toEqual([2, 3, 1]);
  expect(ids("lists")).toEqual([2, 1, 3]);
  expect(ids("firsts")).toEqual([2, 3, 1]);
  expect(statsLine(rows[1])).toBe("51.2 points · 6 lists · avg rank 1.4 · 4 #1s");
  expect(rankLabel(rows[2].average)).toBe("–");
  expect(statsLine(rows[2])).toBe("43.2 points · 5 lists · 4 #1s");
});

it("breaks point ties by list count then title, keeping namesakes separate and accepting empty seasons", () => {
  const l = list(1, [1, 1], [2, 6], [3, 6], [4, 1]);
  l.entries[0].film.title = l.entries[3].film.title = "A".repeat(300);
  const rows = listFigures([l, list(2, [3, 6], [2, 6])]);
  expect(orderFigures(rows, "points").map((r) => r.film.id)).toEqual([2, 3, 1, 4]);
  expect(listFigures([])).toEqual([]);
});

it("keeps the movie's seasons separate, newest first, with ranked entries before unranked", () => {
  const mentions = [null, 3, 1, 7, 2, 2].map((rank, id) => ({ ...source, season: 2026, total: 8, rank, id }));
  const seasons = movieSeasons([{ ...source, season: 2025, total: 3, rank: 1, id: 8 }, ...mentions]);
  expect(seasons.map(({ season, average, total }) => [season, average, total])).toEqual([[2026, 3, 8], [2025, null, 3]]);
  expect(seasons[0].rows.map((r) => r.rank)).toEqual([1, 2, 2, 3, 7, null]);
  expect(movieSeasons([])).toEqual([]);
});

it("restores a sorted, filtered address and ignores unknown, blank or repeated sorts", () => {
  const query = listsQuery("average", "want");
  expect(parseListsQuery(Object.fromEntries(new URLSearchParams(query)))).toEqual({ sort: "average", filter: "want" });
  for (const sort of ["", "constructor", ["firsts", "lists"]]) {
    expect(parseListsQuery({ sort, filter: "unknown" })).toEqual({ sort: "points", filter: null });
  }
  expect(listsQuery("points", null)).toBe("");
});

it("names staff lists and whole-outlet polls as the outlet's own, critics and named polls after a comma", () => {
  expect(byline({ outlet: "Vanity Fair", by: "Staff" })).toBe("Vanity Fair staff");
  expect(byline({ outlet: "BFI / Sight and Sound", by: "Poll" })).toBe("BFI / Sight and Sound poll");
  expect(byline({ outlet: "Film Comment", by: "Editors’ Poll" })).toBe("Film Comment, Editors’ Poll");
  expect(byline({ outlet: "Variety", by: "Guy Lodge" })).toBe("Variety, Guy Lodge");
  expect(byline({ outlet: "The Guardian" })).toBe("The Guardian");
});
