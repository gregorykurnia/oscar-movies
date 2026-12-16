import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { listsFileSchema, type ListsFile } from "../../src/lib/data-files";
import { checkData, readDataSet, type DataSet } from "./data-check";

const film = { imdb: "tt1", rank: 10, title: "One" };
const list = {
  slug: "paper-lee", by: "Lée", outlet: "Paper", publishedOn: "2026-12-01",
  url: "https://example.org/list", ranked: true, films: [film],
};
const file = { season: 2026, lists: [list], excluded: [], skipped: [] };
const parse = (changes: object) => listsFileSchema.safeParse({ ...file, lists: [{ ...list, ...changes }] }).success;

it("accepts tied ranks through 12 films and uncapped unranked lists", () => {
  const films = Array.from({ length: 17 }, (_, i) => ({ ...film, imdb: `tt${i}`, rank: Math.min(i + 1, 10) }));
  expect(parse({ films: films.slice(0, 12) })).toBe(true);
  expect(parse({ films: films.slice(0, 13) })).toBe(false);
  expect(parse({ ranked: false, films: films.map((f) => ({ ...f, rank: null })) })).toBe(true);
  expect(parse({ ranked: false })).toBe(false);
  for (const rank of [0, 11, 1.5, null, undefined]) expect(parse({ films: [{ ...film, rank }] })).toBe(false);
});

it("requires real source details and one ID, allowing long notes", () => {
  for (const bad of [{ by: " " }, { outlet: "" }, { publishedOn: "2026-02-30" }, { url: "javascript:x" },
    { films: [] }, { films: [{ ...film, title: "" }] }, { films: [{ ...film, imdb: undefined }] },
    { films: [{ ...film, wd: "Q1" }] }]) expect(parse(bad)).toBe(false);
  expect(parse({ note: "a".repeat(10000) })).toBe(true);
});

it("rejects duplicate slugs and normalized bylines across outlets, allowing different staff votes", () => {
  const pair = (by: string, slug: string, first = list.by) => listsFileSchema.safeParse({
    ...file, lists: [{ ...list, by: first }, { ...list, by, slug, outlet: "Other" }],
  }).success;
  expect(pair("Other", list.slug)).toBe(false);
  expect(pair(" L.EE ", "other-lee")).toBe(false);
  expect(pair("Staff", "other-staff", "Staff")).toBe(true);
});

it("resolves both IDs across years, rejects unknown films and double votes even under aliases", () => {
  const data: DataSet = {
    movies: [{ path: "movies/2025.json", year: 2025, file: { tt1: { title: "One", slug: "one", countries: ["US"], wd: "Q1" } } }],
    awards: [], editions: [], marks: null,
  };
  const errors = (films: ListsFile["lists"][number]["films"]) =>
    checkData({ ...data, lists: [{ ...file, lists: [{ ...list, films }] }] }, { today: "2026-12-16" }).errors;
  const alias = { title: "Another title", wd: "Q1", rank: 1 };
  expect(errors([alias])).toEqual([]);
  expect(errors([film, alias])).toContainEqual(expect.stringContaining("duplicate film"));
  expect(errors([{ ...film, imdb: "tt2" }])).toContainEqual(expect.stringContaining("unknown film"));
});

it("reads only valid, nonempty files named for their season", () => {
  const dir = mkdtempSync(join(tmpdir(), "lists-"));
  try {
    mkdirSync(join(dir, "lists"));
    writeFileSync(join(dir, "awards.json"), "[]");
    const write = (value: unknown) => writeFileSync(join(dir, "lists/2026.json"), JSON.stringify(value));
    for (const bad of [{ ...file, season: 2025 }, { ...file, lists: [] }]) {
      write(bad);
      expect(readDataSet(dir).errors.join()).toContain("lists/2026.json");
    }
    write(file);
    expect(readDataSet(dir).data.lists).toEqual([file]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
