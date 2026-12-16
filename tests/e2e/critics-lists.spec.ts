import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { eq, inArray } from "drizzle-orm";
import { revalidateAwards } from "../../scripts/lib/load";
import { createScriptDb } from "../../src/db";
import { readDbBranch } from "../../src/db/meta";
import { criticListEntries, criticLists, marks, movies } from "../../src/db/schema";

const season = 2012;
const { db, close } = createScriptDb();
test.afterAll(() => close());

async function seedSeason() {
  expect(await readDbBranch(db)).toBe("test");
  return db.transaction(async (tx) => {
    expect(await tx.select().from(criticLists).where(eq(criticLists.season, season))).toEqual([]);
    const films = await tx.insert(movies).values(["Amber", "Blue", "Coral", "Dune"].map((title) => ({
      title, slug: `fixture-lists-${title.toLowerCase()}`, year: season, countries: [], localId: randomUUID(),
    }))).returning({ id: movies.id, title: movies.title });
    const ids = Object.fromEntries(films.map(({ title, id }) => [title, id]));
    await tx.insert(marks).values([
      { movieId: ids.Amber, watched: true },
      { movieId: ids.Blue, want: true },
      { movieId: ids.Coral, want: true },
    ]);

    const sources = [
      { outlet: "First", ranked: true, entries: { Amber: 1, Blue: 2, Coral: 3 } },
      { outlet: "Second", ranked: true, entries: { Blue: 1 } },
      { outlet: "Annual", ranked: false, entries: { Coral: null, Dune: null } },
    ];
    const listIds: number[] = [];
    for (const { outlet, ranked, entries } of sources) {
      const slug = `fixture-${outlet.toLowerCase()}`;
      const [{ id }] = await tx.insert(criticLists).values({
        season, slug, outlet, ranked, by: "Staff", publishedOn: "2012-12-01", url: `https://example.org/${slug}`,
      }).returning({ id: criticLists.id });
      listIds.push(id);
      await tx.insert(criticListEntries).values(Object.entries(entries).map(([title, rank]) => ({
        listId: id, movieId: ids[title], rank,
      })));
    }
    return { listIds, movieIds: films.map((film) => film.id) };
  });
}

test("critics' lists order, mark filters and the film's mentions", async ({ page }) => {
  test.setTimeout(90_000);
  const { listIds, movieIds } = await seedSeason();
  try {
    expect(await revalidateAwards()).toMatch(/^Expired /);
    await page.goto(`/lists/${season}`);
    const sort = (name: string) => page.getByRole("navigation", { name: "Sort by" })
      .getByRole("link", { name, exact: true });
    const filter = (name: string) => page.getByRole("group", { name: "Filter" })
      .getByRole("button", { name, exact: true });
    const titles = page.locator('h2 a[href^="/movies/"]');
    // Coral 35.5, Dune 27.5, Blue 19, Amber 10. The two firsts tie on count.
    const points = ["Coral", "Dune", "Blue", "Amber"];
    await expect(sort("Points")).toHaveAttribute("aria-current", "page");
    await expect(titles).toHaveText(points);
    await sort("Lists").click();
    await expect(titles).toHaveText(["Coral", "Blue", "Dune", "Amber"]);
    await sort("Average rank").click();
    // Even the most-listed film falls short of five ranked lists.
    await expect(sort("Average rank")).toHaveAttribute("aria-current", "page");
    await expect(titles).toHaveText(points);
    await expect(page.getByText(/avg rank/i)).toHaveCount(0);
    await sort("#1s").click();
    await expect(titles).toHaveText(["Blue", "Amber", "Coral", "Dune"]);

    await filter("Watched").click();
    await expect(titles).toHaveText(["Amber"]);
    await filter("Unwatched").click();
    await expect(titles).toHaveText(["Blue", "Coral", "Dune"]);
    await filter("Want to watch").click();
    await expect(titles).toHaveText(["Blue", "Coral"]);
    await sort("Points").click();
    await expect(titles).toHaveText(["Coral", "Blue"]);
    await filter("Want to watch").click();
    await expect(titles).toHaveText(points);

    await titles.filter({ hasText: /^Coral$/ }).click();
    const section = page.getByRole("region", { name: "Critics' lists" });
    await expect(section.locator("p")).toHaveText("2012: on 2 of 3 lists");
    await expect(section.getByRole("listitem")).toHaveText(["First staff · #3", "Annual staff · unranked"]);
    await expect(section.getByRole("link", { name: "2012" })).toHaveAttribute("href", "/lists/2012");
  } finally {
    await db.transaction(async (tx) => {
      await tx.delete(criticLists).where(inArray(criticLists.id, listIds));
      await tx.delete(marks).where(inArray(marks.movieId, movieIds));
      await tx.delete(movies).where(inArray(movies.id, movieIds));
    });
    expect(await revalidateAwards()).toMatch(/^Expired /);
  }
});
