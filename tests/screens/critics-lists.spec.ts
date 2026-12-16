// Task 15.3. The seeded 2026 films all have countries, so a separate one-film
// season exercises the gap before an unflagged title. Global setup guards both Neon connections.
import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { revalidateAwards } from "../../scripts/lib/load";
import { createScriptDb } from "../../src/db";
import { criticListEntries, criticLists, movies } from "../../src/db/schema";

const out = process.env.SHOTS_OUT ?? "screenshots/phase-15/15.3";
const shapes = [{ width: 390, height: 844 }, { width: 1280, height: 900 }];

async function shot(page: Page, name: string, crop?: Locator) {
  await page.evaluate(() => document.fonts.ready);
  const path = `${out}/${name}-${page.viewportSize()!.width}.png`;
  if (!crop) return page.screenshot({ path, animations: "disabled" });
  // Crops keep a 12px margin of the page around the part, so a mark button's ring or a heading
  // at the part's edge isn't cut by the picture's frame.
  await crop.scrollIntoViewIfNeeded();
  const box = (await crop.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  const x = Math.max(0, box.x - 12), y = Math.max(0, box.y - 12);
  const clip = { x, y, width: Math.min(width, box.x + box.width + 12) - x, height: Math.min(height, box.y + box.height + 12) - y };
  await page.screenshot({ path, clip, animations: "disabled" });
}

function row(link: Locator) {
  return link.locator("xpath=ancestor::div[contains(concat(' ',normalize-space(@class),' '),' grid ')][1]");
}

async function fits(page: Page) {
  const errors = await page.evaluate(() => {
    const bad: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) bad.push("horizontal scroll");
    const nav = document.querySelector('header nav[aria-label="Main"]')!;
    const rect = nav.getBoundingClientRect();
    if (rect.width) {
      const search = nav.nextElementSibling!.getBoundingClientRect();
      if (rect.right > search.left || search.right > innerWidth) bad.push("search");
    }
    for (const el of document.querySelectorAll("main h2, main p, main li, main nav, main time")) {
      const box = el.getBoundingClientRect();
      if (box.right > innerWidth || el.scrollWidth > el.clientWidth + 1) bad.push(el.textContent!.slice(0, 35));
    }
    for (const title of document.querySelectorAll("main h2 a[href^='/movies/']")) {
      const box = title.closest("h2")!.parentElement!.getBoundingClientRect();
      const mark = title.closest("div.grid")!.querySelector("button")!.getBoundingClientRect();
      if (mark.left < box.right) bad.push("marks cover " + title.textContent);
    }
    return bad;
  });
  expect(errors, `at ${page.viewportSize()!.width}px`).toEqual([]);
}

test("the critics' lists page, its rows and sources, and both lengths of movie section", async ({ page }) => {
  test.setTimeout(90_000);
  page.setDefaultTimeout(10_000);
  await page.goto("/lists");
  await expect(page).toHaveURL(/\/lists\/2026$/);
  const links = page.locator('main h2 a[href^="/movies/"]');
  await expect(links.first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 761, 800, 844, 860, 920, 1101]) {
    await page.setViewportSize({ width, height: 800 });
    await fits(page);
  }

  for (const shape of shapes) {
    await page.setViewportSize(shape);
    await page.goto("/lists/2026");
    await expect(links.first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const title = await page.getByRole("heading", { level: 1 }).boundingBox();
    const year = await page.getByRole("button", { name: "Year: 2026" }).boundingBox();
    // The year belongs beside the title, even when the subtitle occupies another line.
    const middle = year!.y + year!.height / 2;
    expect.soft(middle).toBeGreaterThanOrEqual(title!.y);
    expect.soft(middle).toBeLessThanOrEqual(title!.y + title!.height);
    expect.soft(await page.locator("main > p").first().innerText()).toMatch(/average rank.*at least five ranked lists/i);
    await fits(page);
    await shot(page, "lists");
    const top = links.first();
    const topHref = await top.getAttribute("href");
    const last = links.last();
    const oneHref = await row(page.locator("main p").filter({ hasText: /· 1 list\b/ }).last())
      .locator('h2 a[href^="/movies/"]').getAttribute("href");
    const titles = await links.allTextContents();
    const longest = titles.reduce((a, b) => a.length > b.length ? a : b);
    const split = await row(top).locator("p").first().evaluate((p) => {
      // A number and its label must share a line, including "8 #1s" at 390.
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (walker.nextNode()) {
        const node = walker.currentNode;
        for (const match of node.textContent!.matchAll(/[^·]+/g)) {
          const phrase = match[0].trim();
          if (!phrase) continue;
          const start = node.textContent!.indexOf(phrase, match.index);
          range.setStart(node, start);
          range.setEnd(node, start + phrase.length);
          if (range.getClientRects().length > 1) return phrase;
        }
      }
      return null;
    });
    expect.soft(split).toBeNull();
    await shot(page, "first", row(top));
    await shot(page, "long", row(links.nth(titles.indexOf(longest))));
    await shot(page, "last", row(last));
    const sources = page.getByRole("region", { name: "Sources" });
    await expect(sources.getByRole("link").first()).toHaveAttribute("href", /^https?:/);
    await expect(sources.getByRole("heading", { name: "Lists left out" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await shot(page, "sources-end");
    if (shape.width === 390) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      const menu = page.getByRole("dialog", { name: "Menu" });
      await expect(menu.getByRole("link", { name: "Critics' lists" })).toHaveAttribute("aria-current", "page");
      // With the page scrolled to its last line, the full-screen sheet owns the viewport.
      // Its last link must stay clear of the footer, including after scrolling the sheet.
      await menu.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      const geometry = await menu.evaluate((el) => {
        const lastLink = el.querySelector("nav a:last-child")!.getBoundingClientRect();
        const footer = el.lastElementChild!.getBoundingClientRect();
        return { gap: footer.top - lastLink.bottom, overflow: footer.bottom - el.getBoundingClientRect().bottom };
      });
      expect(geometry.gap).toBeGreaterThanOrEqual(0);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      await shot(page, "menu");
      await page.keyboard.press("Escape");
    }
    await page.goto(topHref!);
    const section = page.getByRole("region", { name: "Critics' lists" }).first();
    await expect(section.getByRole("listitem")).toHaveCount(8);
    const orphans = await section.locator("li").evaluateAll((items) => items.filter((item) => {
      const link = item.querySelector("a")!;
      return link.getClientRects()[link.getClientRects().length - 1].bottom < item.querySelector("span")!.getBoundingClientRect().top;
    }).map((item) => item.textContent));
    expect.soft(orphans).toEqual([]);
    await shot(page, "top", section);
    await section.getByRole("button", { name: /Show all/ }).click();
    await expect(section.getByRole("button", { name: "Show fewer" })).toBeVisible();
    await shot(page, "expanded-end", section.getByRole("listitem").last());
    await page.goto(oneHref!);
    await expect(section.getByRole("listitem")).toHaveCount(1);
    await shot(page, "one", section);
    await page.goto("/lists/2025?filter=want");
    await expect(page.getByText("No critics' lists loaded for 2025.")).toBeVisible();
    await shot(page, "empty", page.locator("main > div").filter({ hasText: "No critics' lists loaded" }).first());
  }
});

test("a film with neither scores nor flag keeps its title, year, marks and list figures", async ({ page }) => {
  const { db, close } = createScriptDb();
  const key = randomUUID();
  try {
    await db.transaction(async (tx) => {
      const [film] = await tx.insert(movies).values({
        localId: key, slug: key, title: "A Season Away", countries: [], year: 2013,
      }).returning();
      const [list] = await tx.insert(criticLists).values({
        slug: key, outlet: "Paper", by: "Staff", url: "https://example.org", publishedOn: "2014-12-01",
        season: 2014, ranked: true,
      }).returning();
      await tx.insert(criticListEntries).values({ listId: list.id, movieId: film.id, rank: 10 });
    });
    expect(await revalidateAwards()).toMatch(/^Expired/);
    for (const shape of shapes) {
      await page.setViewportSize(shape);
      await page.goto("/lists/2014");
      const film = row(page.getByRole("link", { name: "A Season Away (2013)" }));
      await expect(film).toContainText("No scores yet");
      await expect(film).toContainText("1 point · 1 list");
      await expect(film.getByRole("img")).toHaveCount(0);
      await fits(page);
      await shot(page, "missing", film);
      // The filter must remain reversible even when the last visible film disappears.
      await page.goto("/lists/2014?filter=want");
      await expect(page.getByRole("heading", { name: "No films match" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Want to watch" })).toHaveAttribute("aria-pressed", "true");
      await fits(page);
      await shot(page, "filtered-empty");
      await page.getByRole("link", { name: "Show all films" }).click();
      await expect(film).toBeVisible();
    }
  } finally {
    try {
      await db.transaction(async (tx) => {
        await tx.delete(criticLists).where(eq(criticLists.slug, key));
        await tx.delete(movies).where(eq(movies.localId, key));
      });
      expect(await revalidateAwards()).toMatch(/^Expired/);
    } finally {
      await close();
    }
  }
});
