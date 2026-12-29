// The Watch list's festival line, Festival and Section filters and Watched view (guide v1.5.11).
// Uses the guarded test build and restores all test marks.
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { inArray } from "drizzle-orm";
import { createScriptDb } from "../../src/db";
import { marks, movies } from "../../src/db/schema";

const OUT = process.env.GALLERY_OUT ?? "screenshots/watch-festival";
const SHAPES = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 900 }];
const WANT = ["the-secret-agent", "hamnet", "anora"];
const WATCHED = ["sentimental-value", "conclave", "it-was-just-an-accident"];

for (const viewport of SHAPES) test(`festival line, filters and Watched gallery at ${viewport.width}px`, async ({ page }) => {
  test.setTimeout(120_000);
  mkdirSync(OUT, { recursive: true });
  const { db, close } = createScriptDb();
  const saved = await db.select().from(marks);
  try {
    const films = await db.select({ id: movies.id, slug: movies.slug }).from(movies).where(inArray(movies.slug, [...WANT, ...WATCHED]));
    expect(films).toHaveLength(6);
    await db.delete(marks);
    await db.insert(marks).values(films.map(({ id, slug }) =>
      WANT.includes(slug) ? { movieId: id, want: true, wantRank: WANT.indexOf(slug) + 1 } : { movieId: id, watched: true }));
    await page.setViewportSize(viewport);
    for (const [state, query, open] of [
      ["to-watch", "", null],
      ["festival-menu", "", "Festival: All"],
      ["section-menu", "?festival=cannes&section=In+Competition", "Section: In Competition"],
      ["watched", "?view=watched", null],
      ["watched-empty", "?view=watched&festival=berlin", null],
    ] as const) {
      await page.goto(`/watch-list${query}`);
      await expect(page.getByRole("button", { name: /^Festival: / })).toBeVisible();
      if (open) {
        await page.getByRole("button", { name: open, exact: true }).click();
        await expect(page.getByRole("menu")).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${state} ${viewport.width}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${OUT}/${state}-${viewport.width}.png` });
    }
  } finally {
    await db.delete(marks);
    if (saved.length > 0) await db.insert(marks).values(saved);
    await close();
  }
});
