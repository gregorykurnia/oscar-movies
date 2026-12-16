// The loader on the `test` branch (IMPLEMENTATION_PLAN.md §3.5, task 1.2): a dry run writes
// nothing, a load is one transaction (a forced error leaves no change), a second run plans
// nothing, the marks are never touched, and a production target exports the marks before
// anything else. A small data set of its own (award `test-load`, films `tt71000001`…) sits
// next to the seeded data; most tests run inside a transaction that is rolled back.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { asc, count, desc, eq, inArray, sql, TransactionRollbackError } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import type { DataSet } from "../../scripts/lib/data-check";
import { runLoad, type LoadOptions } from "../../scripts/lib/load";
import { exportMarksToFile } from "../../scripts/lib/marks";
import { queryCriticLists, queryLatestLists, queryMovieLists } from "../../src/data/critic-lists";
import { createScriptDb } from "../../src/db";
import {
  appMeta,
  awardCategories,
  awards,
  criticLists,
  criticListEntries,
  dataLoads,
  editions,
  marks,
  movies,
  results,
  screenings,
} from "../../src/db/schema";
import { excludedKey } from "../../src/lib/critic-lists";
import { marksFileSchema } from "../../src/lib/data-files";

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

const AWARD = "test-load";
const FILMS = ["tt71000001", "tt71000002", "tt71000003"];

function testData(): DataSet {
  return {
    awards: [
      {
        slug: AWARD,
        name: "Loader Test Awards",
        shortName: "Loader",
        kind: "festival",
        calendarOrder: 900,
        winnersOnly: false,
        isSelection: false,
        categories: [{ slug: "feature", name: "Best Feature", oscarCategory: "picture", sortOrder: 1 }],
      },
    ],
    movies: [
      {
        path: "movies/2024.json",
        year: 2024,
        file: {
          tt71000001: { slug: "test-load-one", title: "Load One", countries: ["US"] },
          tt71000002: { slug: "test-load-two", title: "Load Two", originalTitle: "Deux", originalLang: "fr", countries: ["FR"] },
          tt71000003: { slug: "test-load-three", title: "Load Three", countries: ["JP"], wd: "Q71000003" },
        },
      },
    ],
    editions: [
      {
        path: `editions/${AWARD}/2024.json`,
        edition: {
          award: AWARD,
          year: 2024,
          status: "loaded",
          nominationsOn: "2024-11-01",
          winnersOn: "2024-12-01",
          sourceUrls: ["https://example.org/test-load"],
          results: [
            { category: "feature", imdb: "tt71000001", title: "Load One", outcome: "won" },
            { category: "feature", imdb: "tt71000002", title: "Load Two", outcome: "nominated" },
            { category: "feature", imdb: "tt71000003", title: "Load Three", outcome: "nominated" },
          ],
          screenings: [{ imdb: "tt71000002", title: "Load Two", section: "Competition", sectionOrder: 1 }],
        },
      },
    ],
    marks: null,
  };
}

const quiet: Pick<LoadOptions, "log" | "today"> = { log: () => {}, today: "2026-10-22" };

/** Row counts of every table a load could touch, plus the marks themselves. */
async function snapshot(q: Pick<Tx, "select">) {
  const n = async (table: typeof movies | typeof awards | typeof awardCategories | typeof editions | typeof results | typeof screenings | typeof dataLoads) =>
    (await q.select({ n: count() }).from(table))[0].n;
  return {
    movies: await n(movies),
    awards: await n(awards),
    categories: await n(awardCategories),
    editions: await n(editions),
    results: await n(results),
    screenings: await n(screenings),
    dataLoads: await n(dataLoads),
    marks: await q.select().from(marks).orderBy(asc(marks.movieId)),
  };
}

const ourFilms = (q: Pick<Tx, "select">) =>
  q.select({ id: movies.id }).from(movies).where(inArray(movies.imdbId, FILMS));

describe("the loader", () => {
  it("loads by ID, rolls back, retries, replaces entries and removes only omitted lists", async () => {
    await rolledBack(async (tx) => {
      // Isolate our fixture season from the seeded seasons inside the rollback.
      await tx.delete(criticLists);
      const data = testData();
      const options = { ...quiet, target: "test" as const, dryRun: false };
      const list = {
        slug: "paper-poll", outlet: "Paper", by: "Poll", publishedOn: "2026-12-01",
        url: "https://example.org", ranked: true,
        films: [{ wd: "Q71000003", title: "Different title", rank: 1 }],
      };
      const file = {
        season: 2026, lists: [list, { ...list, by: "Staff", slug: "paper-staff" }],
        excluded: [{ outlet: "Wire", reason: "Reprint" }], skipped: [],
      };
      data.lists = [file];
      const read = () => tx.select({ slug: criticLists.slug, rank: criticListEntries.rank, imdb: movies.imdbId })
        .from(criticLists).innerJoin(criticListEntries, eq(criticLists.id, criticListEntries.listId))
        .innerJoin(movies, eq(movies.id, criticListEntries.movieId)).orderBy(criticLists.slug);
      expect((await runLoad(tx, data, { ...options, dryRun: true })).plan.lists.inserts).toHaveLength(2);
      expect(await read()).toEqual([]);
      await runLoad(tx, data, options);
      const original = await read();
      expect(await queryLatestLists(tx)).toBe(file.season);
      const season = await queryCriticLists(tx, file.season);
      expect(season.excluded).toEqual(file.excluded);
      expect(season.lists).toHaveLength(2);
      const id = season.lists[0].entries[0].film.id;
      expect(await queryMovieLists(tx, id)).toMatchObject([{ total: 2, rank: 1 }, { total: 2, rank: 1 }]);
      expect(original).toEqual(file.lists.map(({ slug }) => ({ slug, rank: 1, imdb: FILMS[2] })));
      expect((await runLoad(tx, data, options)).written).toBe(false);
      await expect(runLoad(tx, { ...data, lists: [] }, options)).rejects.toThrow("plan has problems");
      await expect(runLoad(tx, { ...data, lists: [{ ...file, lists: [] }] }, options)).rejects.toThrow("fail the checks");
      data.lists = [{ ...file, excluded: [], lists: [{ ...list, ranked: false, films: [{ imdb: FILMS[0], title: "One", rank: null }] }] }];
      expect((await runLoad(tx, data, { ...options, only: AWARD })).written).toBe(false);
      await expect(runLoad(tx, data, { ...options, afterWrites: async () => { throw new Error("interrupted"); } }))
        .rejects.toThrow("interrupted");
      expect(await read()).toEqual(original);
      expect((await queryCriticLists(tx, file.season)).excluded).toEqual(file.excluded);
      const { plan } = await runLoad(tx, data, options);
      expect(plan.lists.deletes).toHaveLength(1);
      expect((await queryCriticLists(tx, file.season)).excluded).toEqual([]);
      expect(await queryMovieLists(tx, id)).toEqual([]);
      expect(plan.lists.updates).toHaveLength(1);
      expect(await read()).toEqual([{ slug: list.slug, rank: null, imdb: FILMS[0] }]);
      expect(await tx.select().from(criticListEntries)).toHaveLength(1);
      expect(await ourFilms(tx)).toHaveLength(3);
      expect((await runLoad(tx, data, options)).written).toBe(false);
      const [load] = await tx.select().from(dataLoads).orderBy(desc(dataLoads.id)).limit(1);
      expect(load.summary).toMatchObject({ listsOnly: true, counts: { lists: { update: 1, delete: 1 } } });

      // A sources-only edit must neither advance the race date nor change the votes.
      data.lists[0].excluded = file.excluded;
      await runLoad(tx, data, options);
      const [metadata] = await tx.select().from(dataLoads).orderBy(desc(dataLoads.id)).limit(1);
      expect(metadata.summary).toMatchObject({ listsOnly: true, counts: { exclusions: 1 } });
      expect((await runLoad(tx, data, options)).written).toBe(false);
      const newer = [{ outlet: "Wire", reason: "Updated reason" }];
      const metadataRace = {
        select: tx.select.bind(tx), insert: tx.insert.bind(tx), update: tx.update.bind(tx), delete: tx.delete.bind(tx),
        transaction: async <T>(fn: (inner: Tx) => Promise<T>) => {
          await tx.update(appMeta).set({ value: JSON.stringify(newer) }).where(eq(appMeta.key, excludedKey(2026)));
          return tx.transaction(fn);
        },
      };
      data.lists[0].excluded = [{ outlet: "Wire", reason: "Stale" }];
      await expect(runLoad(metadataRace, data, options)).rejects.toThrow("database changed");
      expect((await queryCriticLists(tx, 2026)).excluded).toEqual(newer);

      // A second writer changes a row after the dry plan, before the locked recheck.
      const competing = {
        select: tx.select.bind(tx), insert: tx.insert.bind(tx), update: tx.update.bind(tx), delete: tx.delete.bind(tx),
        transaction: async <T>(fn: (inner: Tx) => Promise<T>) => {
          await tx.update(criticLists).set({ note: "newer" }).where(eq(criticLists.slug, list.slug));
          return tx.transaction(fn);
        },
      };
      await expect(runLoad(competing, { ...data, lists: [file] }, options)).rejects.toThrow("database changed");
      expect(await tx.select().from(criticLists)).toMatchObject([{ note: "newer" }]);
    });
  }, 90000);

  it("writes nothing on a dry run, and lists every planned write", async () => {
    const before = await snapshot(db);
    const lines: string[] = [];
    const { plan, written } = await runLoad(db, testData(), {
      target: "test",
      dryRun: true,
      today: "2026-10-22",
      log: (l) => lines.push(l),
    });
    expect(written).toBe(false);
    expect(plan.movies.inserts.map((m) => m.key)).toEqual(FILMS);
    expect(plan.results.inserts).toHaveLength(3);
    expect(lines.join("\n")).toContain(`${AWARD} 2024: new edition; results 3 new, 0 changed, 0 removed; screenings 1 new, 0 changed, 0 removed`);
    expect(lines.at(-1)).toBe("Dry run: nothing was written.");
    expect(await snapshot(db)).toEqual(before);
  });

  it("loads the files, writes a data_loads row, leaves the marks, and a second run plans nothing", async () => {
    await rolledBack(async (tx) => {
      const before = await snapshot(tx);
      const first = await runLoad(tx, testData(), { target: "test", dryRun: false, gitCommit: "abc1234", ...quiet });
      expect(first.written).toBe(true);

      const after = await snapshot(tx);
      expect(after).toEqual({
        ...before,
        movies: before.movies + 3,
        awards: before.awards + 1,
        categories: before.categories + 1,
        editions: before.editions + 1,
        results: before.results + 3,
        screenings: before.screenings + 1,
        dataLoads: before.dataLoads + 1,
      });
      const [load] = await tx.select().from(dataLoads).orderBy(desc(dataLoads.id)).limit(1);
      expect(load).toMatchObject({
        kind: "awards",
        gitCommit: "abc1234",
        summary: { target: "test", only: null, editions: [`${AWARD}/2024`] },
      });
      const [three] = await tx.select().from(movies).where(eq(movies.imdbId, "tt71000003"));
      expect(three).toMatchObject({ slug: "test-load-three", wikidataId: "Q71000003", countries: ["JP"], year: 2024 });

      const second = await runLoad(tx, testData(), { target: "test", dryRun: false, ...quiet });
      expect(second.written).toBe(false);
      expect(second.plan.problems).toEqual([]);
      expect(await snapshot(tx)).toEqual(after);
    });
  });

  it("applies a correction: changed and removed results, a changed film, then plans nothing", async () => {
    await rolledBack(async (tx) => {
      await runLoad(tx, testData(), { target: "test", dryRun: false, ...quiet });
      // Mark a film, to prove a reload never touches marks.
      const [one] = await tx.select({ id: movies.id }).from(movies).where(eq(movies.imdbId, "tt71000001"));
      await tx.insert(marks).values({ movieId: one.id, watched: true, want: false });
      const marksBefore = (await snapshot(tx)).marks;

      const data = testData();
      const e = data.editions[0].edition;
      e.results = [
        { category: "feature", imdb: "tt71000001", title: "Load One", outcome: "nominated" },
        { category: "feature", imdb: "tt71000002", title: "Load Two", outcome: "won" },
      ];
      e.screenings = [];
      data.movies[0].file.tt71000001 = { ...data.movies[0].file.tt71000001, countries: ["US", "GB"] };

      const lines: string[] = [];
      const { plan } = await runLoad(tx, data, { ...quiet, target: "test", dryRun: false, log: (l) => lines.push(l) });
      expect(plan.results.updates).toHaveLength(2);
      expect(plan.results.deletes.map((d) => d.label)).toEqual([`result ${AWARD} 2024 feature: Load Three (tt71000003), nominated`]);
      expect(lines.join("\n")).toContain('update  movie tt71000001 (Load One): countries ["US"] → ["US","GB"]');

      const rows = await tx
        .select({ imdb: movies.imdbId, outcome: results.outcome })
        .from(results)
        .innerJoin(movies, eq(movies.id, results.movieId))
        .where(inArray(movies.imdbId, FILMS))
        .orderBy(asc(movies.imdbId));
      expect(rows).toEqual([
        { imdb: "tt71000001", outcome: "nominated" },
        { imdb: "tt71000002", outcome: "won" },
      ]);
      // The film that left the edition stays: a load never deletes a movie.
      expect(await ourFilms(tx)).toHaveLength(3);
      expect((await snapshot(tx)).marks).toEqual(marksBefore);
      expect((await runLoad(tx, data, { target: "test", dryRun: false, ...quiet })).written).toBe(false);
    });
  });

  it.each(["imdbId", "wikidataId", "tmdbId"] as const)("reuses an app film matched by %s without changing its link or personal notes", async (field) => {
    await rolledBack(async (tx) => {
      const ids = { imdbId: FILMS[0], wikidataId: "Q71000001", tmdbId: 71000001 };
      const [film] = await tx.insert(movies).values({
        localId: randomUUID(), slug: "test-load-app-one", title: "Draft One", year: 2023, countries: [],
        [field]: ids[field], tmdbScore: 7.5,
      }).returning();
      await tx.insert(marks).values({
        movieId: film.id, want: true, wantRank: 1, releaseOn: "2027-02-03", platform: "Cinema",
      });
      const before = await snapshot(tx);
      const data = testData();
      data.movies[0].file[FILMS[0]] = { ...data.movies[0].file[FILMS[0]], wd: ids.wikidataId, tmdb: ids.tmdbId };
      data.editions[0].edition.screenings!.push({ imdb: FILMS[0], title: "Load One", section: "Competition", sectionOrder: 1 });

      const dry = await runLoad(tx, data, { target: "test", dryRun: true, ...quiet });
      expect(dry.written).toBe(false);
      expect(dry.plan.movies.inserts).toHaveLength(2);
      expect(dry.plan.movies.updates.map((u) => u.id)).toEqual([film.id]);
      expect(await snapshot(tx)).toEqual(before);
      expect((await tx.select().from(movies).where(eq(movies.id, film.id)))[0]).toEqual(film);

      expect((await runLoad(tx, data, { target: "test", dryRun: false, ...quiet })).written).toBe(true);
      expect((await tx.select().from(movies).where(eq(movies.id, film.id)))[0]).toMatchObject({
        ...ids, id: film.id, localId: film.localId, slug: film.slug,
        title: "Load One", year: 2024, countries: ["US"], tmdbScore: 7.5,
      });
      expect((await snapshot(tx)).marks).toEqual(before.marks);
      expect(await ourFilms(tx)).toHaveLength(3);
      expect(await tx.select().from(results).where(eq(results.movieId, film.id))).toHaveLength(1);
      expect(await tx.select().from(screenings).where(eq(screenings.movieId, film.id))).toHaveLength(1);
      const after = await snapshot(tx);
      const second = await runLoad(tx, data, { target: "test", dryRun: false, ...quiet });
      expect(second.written).toBe(false);
      expect(second.plan.problems).toEqual([]);
      expect(await snapshot(tx)).toEqual(after);
    });
  });

  it("keeps omitted known IDs and unrelated manual/TMDB films, without merging equal titles", async () => {
    await rolledBack(async (tx) => {
      const saved = await tx.insert(movies).values([
        {
          localId: randomUUID(), slug: "test-load-app-one", title: "Load One", year: 2024, countries: ["US"],
          imdbId: FILMS[0], wikidataId: "Q71000001", tmdbId: 71000001,
        },
        { localId: randomUUID(), slug: "test-load-manual-two", title: "Load Two", year: 2024, countries: [] },
        { localId: randomUUID(), slug: "test-load-unrelated-tmdb", title: "Unrelated", year: 2030, countries: [], tmdbId: 71000009 },
      ]).returning();
      await tx.insert(marks).values(saved.map((film, i) => ({
        movieId: film.id, want: true, wantRank: i + 1, releaseOn: "2027-02-03", platform: "Cinema",
      })));
      const before = await snapshot(tx);
      const first = await runLoad(tx, testData(), { target: "test", dryRun: false, ...quiet });
      expect(first.plan.movies.inserts).toHaveLength(2);
      expect(first.plan.movies.updates).toEqual([]);
      expect(await tx.select().from(movies).where(inArray(movies.id, saved.map((m) => m.id))).orderBy(asc(movies.id))).toEqual(saved);
      expect((await snapshot(tx)).marks).toEqual(before.marks);
      expect((await runLoad(tx, testData(), { target: "test", dryRun: false, ...quiet })).written).toBe(false);
    });
  });

  it.each(["split-wikidata", "split-tmdb", "changed-wikidata", "changed-tmdb", "changed-imdb"])("refuses the whole load for %s identities", async (conflict) => {
    await rolledBack(async (tx) => {
      const saved = await tx.insert(movies).values([
        {
          localId: randomUUID(), slug: "test-load-app-one", title: "Draft One", year: 2023, countries: [],
          imdbId: conflict === "changed-imdb" ? "tt71000999" : FILMS[0], wikidataId: "Q71000001", tmdbId: 71000001,
        },
        {
          localId: randomUUID(), slug: "test-load-conflict-two", title: "Other film", year: 2023, countries: [],
          wikidataId: "Q71000002", tmdbId: 71000002,
        },
      ]).returning();
      await tx.insert(marks).values({ movieId: saved[0].id, want: true, wantRank: 1, platform: "Cinema" });
      const before = await snapshot(tx);
      const data = testData();
      data.movies[0].file[FILMS[0]] = {
        ...data.movies[0].file[FILMS[0]],
        wd: conflict === "split-wikidata" ? "Q71000002" : conflict === "changed-wikidata" ? "Q71000999" : "Q71000001",
        tmdb: conflict === "split-tmdb" ? 71000002 : conflict === "changed-tmdb" ? 71000999 : 71000001,
      };
      const lines: string[] = [];
      await expect(runLoad(tx, data, { target: "test", dryRun: false, ...quiet, log: (l) => lines.push(l) })).rejects.toThrow(
        "The plan has problems (above). Nothing was written.",
      );
      expect(lines.join("\n")).toContain("conflicting external IDs");
      expect(await snapshot(tx)).toEqual(before);
      expect(await tx.select().from(movies).where(inArray(movies.id, saved.map((m) => m.id))).orderBy(asc(movies.id))).toEqual(saved);
    });
  });

  it("is one transaction: an error after the writes leaves no change at all", async () => {
    // On the real connection (no outer transaction), so the loader's own transaction is the
    // only thing that can undo the writes.
    const before = await snapshot(db);
    try {
      await expect(
        runLoad(db, testData(), {
          target: "test",
          dryRun: false,
          ...quiet,
          afterWrites: async (tx) => {
            // Every write is in by now, visible inside the transaction.
            expect(await ourFilms(tx)).toHaveLength(3);
            throw new Error("Forced error after the writes");
          },
        }),
      ).rejects.toThrow("Forced error after the writes");
      expect(await snapshot(db)).toEqual(before);
      expect(await ourFilms(db)).toEqual([]);
      expect(await db.select().from(awards).where(eq(awards.slug, AWARD))).toEqual([]);
    } finally {
      await removeLeftovers();
    }
  });

  it("refuses data that fails the checks, and writes nothing", async () => {
    const before = await snapshot(db);
    const data = testData();
    data.editions[0].edition.results.push({ category: "feature", imdb: "tt71000009", title: "Nowhere", outcome: "nominated" });
    await expect(runLoad(db, data, { target: "test", dryRun: false, ...quiet })).rejects.toThrow(
      /fail the checks[\s\S]*tt71000009 is in no movie file/,
    );
    expect(await snapshot(db)).toEqual(before);
  });

  describe("on a production target", () => {
    const file = ".cache/test-load-marks.json";
    afterEach(() => rmSync(file, { force: true }));

    it("exports the marks before it reads or writes anything", async () => {
      rmSync(file, { force: true });
      await rolledBack(async (tx) => {
        const [wanted] = await tx.select({ movieId: marks.movieId }).from(marks).where(eq(marks.want, true)).limit(1);
        await tx.update(marks).set({ favorite: true }).where(eq(marks.movieId, wanted.movieId));
        const events: string[] = [];
        await runLoad(tx, testData(), {
          target: "production",
          dryRun: false,
          today: "2026-10-22",
          log: (l) => events.push(l.split("\n")[0]),
          backupMarks: async () => {
            events.push("backup");
            expect(await ourFilms(tx)).toEqual([]);
            return exportMarksToFile(tx, { target: "test", file, allowShrink: false });
          },
        });
        expect(events[0]).toBe("backup");
        expect(events[1]).toMatch(/^Exported \d+ films with marks, notes or local snapshots from test to \.cache\/test-load-marks\.json\.$/);
        expect(events[2]).toMatch(/^Load plan for production: \d+ writes\.$/);
        const exported = marksFileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
        const marked = (await snapshot(tx)).marks;
        expect(exported).toHaveLength(marked.length);
        expect(exported.filter((m) => m.favorite === true)).toHaveLength(marked.filter((m) => m.favorite).length);
        expect(exported.every((m) => typeof m.favorite === "boolean")).toBe(true);
        expect(await ourFilms(tx)).toHaveLength(3);
      });
    });

    it("writes nothing when the export fails, or when there is no export", async () => {
      const before = await snapshot(db);
      await expect(
        runLoad(db, testData(), {
          target: "production",
          dryRun: false,
          ...quiet,
          backupMarks: () => Promise.reject(new Error("disk full")),
        }),
      ).rejects.toThrow(/The marks export failed, so nothing was loaded\.\ndisk full/);
      await expect(runLoad(db, testData(), { target: "production", dryRun: true, ...quiet })).rejects.toThrow(
        /exports the marks first/,
      );
      expect(await snapshot(db)).toEqual(before);
      expect(existsSync(file)).toBe(false);
    });
  });
});

/** Only if a failed assertion let the forced-error load through: removes the test set. */
async function removeLeftovers() {
  const ids = (await ourFilms(db)).map((m) => m.id);
  const [award] = await db.select({ id: awards.id }).from(awards).where(eq(awards.slug, AWARD));
  const ours = sql`${dataLoads.summary}->'editions' ? ${`${AWARD}/2024`}`;
  const [{ n: loads }] = await db.select({ n: count() }).from(dataLoads).where(ours);
  if (!award && ids.length === 0 && loads === 0) return;
  await db.transaction(async (tx) => {
    await tx.delete(dataLoads).where(ours);
    if (award) {
      await tx.delete(editions).where(eq(editions.awardId, award.id));
      await tx.delete(awardCategories).where(eq(awardCategories.awardId, award.id));
      await tx.delete(awards).where(eq(awards.id, award.id));
    }
    if (ids.length > 0) await tx.delete(movies).where(inArray(movies.id, ids));
  });
}
