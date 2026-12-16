import { expect, it } from "vitest";
import { listsFileSchema } from "../../src/lib/data-files";
import { reconcileLists } from "./reconcile-lists";

const doc = `Paper — December 1, 2026
Best films
https://example.org
Lee
2 — One
8 — One
10 — Two / Three
Pat
— Four
Wire — December 3, 2026
Reprint
https://example.org/wire
Runs Lee’s picks`;

function fixture() {
  return listsFileSchema.parse({
    season: 2026,
    lists: [{
      slug: "paper-lee", outlet: "Paper", by: "Lee", ranked: true,
      publishedOn: "2026-12-01", url: "https://example.org",
      films: [
        { title: "One", imdb: "tt1", rank: 2 },
        { title: "Two", imdb: "tt2", rank: 10 },
        { title: "Three", imdb: "tt3", rank: 10 },
      ],
    }],
    excluded: [{ outlet: "Paper", by: "Pat", reason: "Second outlet" }, { outlet: "Wire", reason: "Reprint" }],
    skipped: [{ slug: "paper-lee", title: "One", reason: "Repeat" }],
  });
}

it("accounts for both sides of a tie, each duplicate and whole exclusions on repeated runs", () => {
  const file = fixture();
  for (let i = 0; i < 2; i++)
    expect(reconcileLists(doc.replaceAll("\n", "\r\n"), file)).toEqual({ lists: 1, excluded: 2, entries: 3, skipped: 1 });
});

it.each(["", doc.replace("Two", "TWO"), doc.replace("2 —", "3 —"), doc.replace("8 — One", "8 — One\n8 — One"),
  doc.replace(" / Three", ""), doc.replace("Lee\n", ""), doc.replace("Lee\n", "Lee\n— Four\nLee\n"),
  doc.replace("Pat\n", "Sam\n"), doc.replace("Three", "x".repeat(10000)), doc.split("Wire —")[0],
])("rejects changed or incomplete exports %#", source => {
  expect(() => reconcileLists(source, fixture())).toThrow();
});

it("checks the order of unranked staff picks and accounts for each staff mention", () => {
  const file = fixture();
  const list = file.lists[0];
  list.outlet = "KPBS";
  list.by = "Staff";
  list.ranked = false;
  list.films.forEach(f => f.rank = null);
  file.excluded = [];
  const source = `KPBS — December 1, 2026
Staff picks
https://example.org
Staff Favorites
— One (Lee)
— Two (Pat)
— One (Kim)
— Three (Sam)`;
  expect(reconcileLists(source, file).entries).toBe(3);
  expect(() => reconcileLists(source.replace("— One (Kim)", ""), file)).toThrow();
  list.films.reverse();
  expect(() => reconcileLists(source, file)).toThrow();
});
