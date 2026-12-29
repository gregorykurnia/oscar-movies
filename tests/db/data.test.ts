// The data layer (`src/data/`, IMPLEMENTATION_PLAN.md §5.1, task 1.6) against the seeded `test`
// data: the 97th Oscars (2024 films), International submissions, 2026's open season, and the
// seeded marks (Anora watched, Conclave want to watch; `tests/fixtures/marks.json`). The
// uncached `queryX` functions are tested; the cached `getX` wrappers only add the cache.
// Tests that add rows run inside a transaction that is rolled back.
import { eq, TransactionRollbackError } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createScriptDb } from "../../src/db";
import { dataLoads, marks, movies } from "../../src/db/schema";
import { queryFilmCount } from "../../src/data/films";
import { queryLastUpdate } from "../../src/data/loads";
import { queryOscarEdition, queryOscarResults, querySubmissions } from "../../src/data/oscars";
import {
  buildWatchList,
  queryMarks,
  querySeasonFilms,
  queryUsedPlatforms,
  queryWantedFilms,
  queryWatchedFilms,
} from "../../src/data/watch-list";

const { db, close } = createScriptDb();
afterAll(() => close());

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function rolledBack(fn: (tx: Tx) => Promise<void>) {
  try {
    await db.transaction(async (tx) => {
      await fn(tx);
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }
}

async function movieBySlug(slug: string) {
  const [row] = await db.select().from(movies).where(eq(movies.slug, slug));
  return row;
}

describe("film rows", () => {
  it("counts every film", async () => {
    const [row] = await db.select({ id: movies.id }).from(movies).limit(1);
    expect(row).toBeDefined();
    expect(await queryFilmCount(db)).toBeGreaterThan(1000);
  });

  it("carry titles, countries and the stored scores and average", async () => {
    const entries = await queryOscarResults(db, 2024, "international", "won");
    const [entry] = entries;
    const stored = await movieBySlug("im-still-here");
    expect(entry.film).toEqual({
      id: stored.id,
      slug: "im-still-here",
      title: "I'm Still Here",
      originalTitle: "Ainda Estou Aqui",
      originalLang: "pt-BR",
      year: 2024,
      countries: ["BR", "FR"],
      flag: "BR",
      scores: {
        imdb: stored.imdbRating,
        rt: stored.rtScore,
        mc: stored.mcScore,
        tmdb: stored.tmdbScore,
        lb: stored.lbRating,
        average: stored.avgScore,
        count: stored.scoreCount,
      },
    });
  });
});

describe("last update", () => {
  it("is the latest award load, not a score refresh", async () => {
    await rolledBack(async (tx) => {
      await tx.insert(dataLoads).values({ kind: "race-update", summary: {}, loadedAt: new Date("2030-01-02T10:00:00Z") });
      await tx.insert(dataLoads).values({ kind: "scores", summary: {}, loadedAt: new Date("2030-01-03T10:00:00Z") });
      await tx.insert(dataLoads).values({ kind: "awards", summary: { listsOnly: true }, loadedAt: new Date("2030-01-04T10:00:00Z") });
      expect(await queryLastUpdate(tx)).toEqual(new Date("2030-01-02T10:00:00Z"));
    });
    expect(await queryLastUpdate(db)).toBeInstanceOf(Date);
  });
});

describe("Oscar editions", () => {
  it("read a finished year's dates and status", async () => {
    expect(await queryOscarEdition(db, 2024)).toEqual({
      year: 2024,
      ordinal: "97th",
      status: "loaded",
      note: null,
      shortlistOn: "2024-12-17",
      nominationsOn: "2025-01-23",
      winnersOn: "2025-03-02",
    });
  });

  it("read the open season as partial", async () => {
    expect(await queryOscarEdition(db, 2026)).toMatchObject({ year: 2026, ordinal: "99th", status: "partial" });
  });

  it("return null for a year with no edition", async () => {
    expect(await queryOscarEdition(db, 1990)).toBeNull();
  });
});

describe("Oscar results by year and category", () => {
  it("list Best Picture's nominees with the winner first", async () => {
    const picture = await queryOscarResults(db, 2024, "picture");
    expect(picture).toHaveLength(10);
    expect(picture[0]).toMatchObject({ outcome: "won", film: { slug: "anora", flag: "US" }, country: null });
    expect(picture.slice(1).every((e) => e.outcome === "nominated")).toBe(true);
    const titles = picture.slice(1).map((e) => e.film.title);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("include the shortlist by default, furthest stage first", async () => {
    const documentary = await queryOscarResults(db, 2024, "documentary");
    expect(documentary.map((e) => e.outcome)).toEqual([
      "won",
      ...Array(4).fill("nominated"),
      ...Array(10).fill("shortlisted"),
    ]);
  });

  it("reach back to eligible films when asked", async () => {
    expect(await queryOscarResults(db, 2024, "animated")).toHaveLength(5);
    const animated = await queryOscarResults(db, 2024, "animated", "submitted");
    expect(animated).toHaveLength(30);
    expect(animated.at(-1)?.outcome).toBe("eligible");
  });

  it("carry the submitting country as the winner's flag for International", async () => {
    const international = await queryOscarResults(db, 2024, "international");
    expect(international).toHaveLength(15);
    const [winner] = international;
    expect(winner).toMatchObject({ outcome: "won", country: "BR", film: { flag: "BR" } });
  });

  it("are empty for a category with no results that year", async () => {
    expect(await queryOscarResults(db, 2026, "picture")).toEqual([]);
  });
});

describe("International submissions", () => {
  it("list every submission of a year with its country", async () => {
    const submissions = await querySubmissions(db, 2024);
    expect(submissions).toHaveLength(89);
    expect(submissions.every((e) => e.country !== null && e.film.flag === e.country)).toBe(true);
    expect(submissions.map((e) => e.outcome).slice(0, 15)).toEqual([
      "won",
      ...Array(4).fill("nominated"),
      ...Array(10).fill("shortlisted"),
    ]);
    expect(new Set(submissions.slice(15).map((e) => e.outcome))).toEqual(new Set(["eligible", "submitted"]));
  });

  it("list the open season's submissions announced so far", async () => {
    const submissions = await querySubmissions(db, 2026);
    expect(submissions).toHaveLength(100);
    expect(submissions.every((e) => e.outcome === "submitted")).toBe(true);
  });
});

describe("marks and the watch list", () => {
  it("read the seeded marks", async () => {
    const anora = await movieBySlug("anora");
    const conclave = await movieBySlug("conclave");
    expect(await queryMarks(db)).toEqual(
      [
        { movieId: anora.id, watched: true, want: false },
        { movieId: conclave.id, watched: false, want: true },
      ].sort((a, b) => a.movieId - b.movieId),
    );
  });

  it("skip marks that are both off", async () => {
    await rolledBack(async (tx) => {
      const [film] = await tx
        .insert(movies)
        .values({ slug: "test-data-off", title: "Off", year: 1990, countries: ["US"], imdbId: "tt82000001" })
        .returning({ id: movies.id });
      await tx.insert(marks).values({ movieId: film.id, watched: false, want: false });
      expect((await queryMarks(tx)).some((m) => m.movieId === film.id)).toBe(false);
    });
  });

  it("list a season's films with their furthest stage and nominations", async () => {
    const season = await querySeasonFilms(db, 2024);
    // Picture 10, Documentary 15, International 89, Animated 30, less films in two categories.
    expect(season.length).toBeGreaterThan(130);
    expect(season.length).toBeLessThanOrEqual(144);
    expect(season.find((f) => f.film.slug === "anora")).toMatchObject({ stage: "won", nominations: 1, submittedBy: null, film: { flag: "US" } });
    expect(season.find((f) => f.film.slug === "im-still-here")).toMatchObject({
      stage: "won",
      film: { flag: "BR" },
    });
    // I'm Still Here was nominated for Best Picture and won International.
    expect(season.find((f) => f.film.slug === "im-still-here")).toMatchObject({
      nominations: 2,
      pill: "won",
      categories: ["Picture", "International"],
      submittedBy: "BR",
    });
    // International's eligible reads Not nominated; Animated's eligible list stays Eligible (1.R).
    const eligible = season.filter((f) => f.stage === "eligible");
    const intl = eligible.filter((f) => f.categories.join() === "International");
    const animated = eligible.filter((f) => f.categories.join() === "Animated");
    expect(intl.length).toBeGreaterThan(50);
    expect(intl.every((f) => f.pill === "not-nominated")).toBe(true);
    expect(animated.length).toBeGreaterThan(0);
    expect(animated.every((f) => f.pill === "eligible")).toBe(true);
  });

  it("list the want-to-watch films, including ones with no Oscar result", async () => {
    await rolledBack(async (tx) => {
      const [film] = await tx
        .insert(movies)
        .values({ slug: "test-data-want", title: "Want", year: 1990, countries: ["FR"], imdbId: "tt82000002" })
        .returning({ id: movies.id });
      await tx.insert(marks).values({ movieId: film.id, want: true });
      const wanted = await queryWantedFilms(tx);
      expect(wanted.map((f) => f.film.slug)).toEqual(["conclave", "test-data-want"]);
      expect(wanted[0]).toMatchObject({ stage: "nominated", nominations: 1, film: { flag: "GB" } });
      expect(wanted[1]).toMatchObject({ stage: null, nominations: 0, submittedBy: null, film: { flag: "FR" } });
    });
  });

  it("list the want-to-watch films in the owner's order with their release notes, unranked last", async () => {
    await rolledBack(async (tx) => {
      const films = await tx
        .insert(movies)
        .values([
          { slug: "test-data-rank-a", title: "Zed", year: 2025, countries: ["US"], imdbId: "tt82000011" },
          { slug: "test-data-rank-b", title: "Alpha", year: 2025, countries: ["US"], imdbId: "tt82000012" },
        ])
        .returning({ id: movies.id });
      // The seeded Conclave is rank 1 after the migration or the seed.
      await tx.update(marks).set({ wantRank: 2 }).where(eq(marks.want, true));
      await tx.insert(marks).values([
        { movieId: films[0].id, want: true, wantRank: 1, releaseOn: "2026-12-12", platform: "Netflix" },
        { movieId: films[1].id, want: true },
      ]);
      const wanted = await queryWantedFilms(tx);
      expect(wanted.map((f) => [f.film.slug, f.wantRank, f.releaseOn, f.platform])).toEqual([
        ["test-data-rank-a", 1, "2026-12-12", "Netflix"],
        ["conclave", 2, null, null],
        ["test-data-rank-b", null, null, null],
      ]);
    });
  });

  it("say where a film first played, and list the watched films by title", async () => {
    await rolledBack(async (tx) => {
      const [none] = await tx
        .insert(movies)
        .values({ slug: "test-data-no-festival", title: "Zz No Festival", year: 2025, countries: ["US"], imdbId: "tt82000031" })
        .returning({ id: movies.id });
      // Both played Cannes and then Toronto in 2025; Cannes comes first.
      const agent = await movieBySlug("the-secret-agent");
      const value = await movieBySlug("sentimental-value");
      const watched = { watched: true, want: false, wantRank: null, queueRank: null };
      for (const id of [none.id, value.id]) {
        await tx.insert(marks).values({ movieId: id, ...watched }).onConflictDoUpdate({ target: marks.movieId, set: watched });
      }
      await tx.insert(marks).values({ movieId: agent.id, want: true }).onConflictDoUpdate({ target: marks.movieId, set: { want: true, watched: false } });

      const cannes = { festival: "cannes", year: 2025, section: "In Competition", sectionOrder: 1 };
      expect((await queryWantedFilms(tx)).find((f) => f.film.id === agent.id)?.debut).toEqual(cannes);
      const films = await queryWatchedFilms(tx);
      expect(films.find((f) => f.film.id === value.id)?.debut).toEqual(cannes);
      expect(films.find((f) => f.film.id === none.id)).toMatchObject({ debut: null, stage: null, nominations: 0 });
      expect(films.map((f) => f.film.id)).not.toContain(agent.id);
      const titles = films.map((f) => f.film.title);
      expect(titles.indexOf("Sentimental Value")).toBeLessThan(titles.indexOf("Zz No Festival"));
    });
    // The season's rows carry it too.
    const season = await querySeasonFilms(db, 2025);
    expect(season.find((f) => f.film.slug === "sentimental-value")?.debut?.festival).toBe("cannes");
  });

  it("list the platforms used before, newest first, once each, even on films no longer wanted", async () => {
    await rolledBack(async (tx) => {
      const films = await tx
        .insert(movies)
        .values([
          { slug: "test-data-plat-a", title: "A", year: 2025, countries: ["US"], imdbId: "tt82000021" },
          { slug: "test-data-plat-b", title: "B", year: 2025, countries: ["US"], imdbId: "tt82000022" },
          { slug: "test-data-plat-c", title: "C", year: 2025, countries: ["US"], imdbId: "tt82000023" },
        ])
        .returning({ id: movies.id });
      await tx.insert(marks).values([
        { movieId: films[0].id, platform: "Zz Old Platform", updatedAt: new Date("2030-01-01T00:00:00Z") },
        { movieId: films[1].id, want: true, platform: "Zz New Platform", updatedAt: new Date("2030-03-01T00:00:00Z") },
        { movieId: films[2].id, want: true, platform: "Zz Old Platform", updatedAt: new Date("2030-02-01T00:00:00Z") },
      ]);
      const used = (await queryUsedPlatforms(tx)).filter((p) => p.startsWith("Zz "));
      expect(used).toEqual(["Zz New Platform", "Zz Old Platform"]);
      await tx.update(marks).set({ platform: "Zz Unwanted Platform" }).where(eq(marks.movieId, films[0].id));
      const wanted = (await queryUsedPlatforms(tx, true)).filter((p) => p.startsWith("Zz "));
      expect(wanted).toEqual(["Zz New Platform", "Zz Old Platform"]);
    });
  });

  it("drop watched and wanted films from the season's section", async () => {
    const [wanted, season, allMarks] = await Promise.all([
      queryWantedFilms(db),
      querySeasonFilms(db, 2024),
      queryMarks(db),
    ]);
    const list = buildWatchList(wanted, season, allMarks);
    expect(list.want.map((f) => f.film.slug)).toEqual(["conclave"]);
    const slugs = list.unwatched.map((f) => f.film.slug);
    expect(slugs).not.toContain("anora");
    expect(slugs).not.toContain("conclave");
    expect(list.unwatched).toHaveLength(season.length - 2);
  });
});
