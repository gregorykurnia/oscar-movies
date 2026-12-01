# Gotham 2026 winners

Phase 14 brief (planned 2026-12-01). Before each task, read **Request and smallest design** and that task's entry under **Task briefs**.

## Request and smallest design

Owner (2026-12-01): "results of gotham is out. Can u orchestrate collab for the nvidia nim free models to do some of the implementation instead of just the codex ones? I wanna see how well they do hehe but dont call on kimi"

What it adds for the owner: the 36th Gotham Awards winners (ceremony 30 Nov 2026) count in the 2026 race for Picture, International Feature and Documentary, and show on the Gotham award page and the film pages.

- `data/editions/gotham/2026.json` is `partial`: 26 nominees in `picture`, `international` and `documentary`, winners due. Only these three categories exist in the app (`data/awards.json`); Gotham's other prizes have no place here.
- Smallest design: run **Update the race** (`docs/update-the-race.md`, sections 2–4) for this one edition. No code change unless a script can't read the source.
- **Who does what:** the two free NVIDIA NIM models do the file work (14.1 builds, 14.2 checks it against a second source); Codex loads `test` (14.3, it touches the database); Opus checks everything and scores the two NIM rows (14.R). Kimi K3.1 Pro is not used (owner).
- **NIM rows never touch the database, `.env*` files or `data/marks.json`** (the owner's personal marks backup): they edit only the files their brief names. The research scripts read the TMDB token themselves; never open, print or copy it.

## Before the run

Nothing to set up. Production waits for the owner: the *Owner, after 14.R* line under Phase 14 in `IMPLEMENTATION_PLAN.md`.

## Task briefs

### 14.1 Fill the Gotham 2026 winners (NIM Step 5 Preview)

1. Run `npx tsx scripts/research/critics.ts --award gotham --years 2026 --refresh`, then `npx tsx scripts/research/imdb.ts --award gotham --years 2026 --refresh` (always in this order: `critics.ts` drops IMDb's rows).
2. The winners are on [Wikipedia's 2026 page](https://en.wikipedia.org/wiki/Gotham_Independent_Film_Awards_2026) (bold rows). A tie gives two winners in one category; keep both. Every winner is a film already among the 26 nominees: if a script turns a nominee into a different film or adds a film that isn't a nominee, that's a bug in the run; stop and say so in **Report**, don't hand-edit around it.
3. If the edition doesn't end up `complete` with a `winnersOn` date because the script can't read the ceremony day, add `"winnersOn": "2026-11-30"` to the `gotham/2026` entry of `scripts/research/sources/critics.json` with a `why` quoting the page line that gives the date, and rerun step 1.
4. `npm run data:check` must pass. `npx vitest related <changed scripts> --run` only if a script changed (it shouldn't).
5. Run step 1 again: the edition file must not change.
6. Fill **Report → 14.1** below: each winner (category, film, IMDb ID), the status and dates, and anything the scripts printed as unresolved.
7. Commit only `data/editions/gotham/2026.json`, `data/movies/*.json` if the scripts changed one, `scripts/research/sources/critics.json` if step 3 ran, this brief and the plan row.

Done when:
- Every winner Wikipedia bolds in the three categories is `outcome: "won"`, all other nominees unchanged, each with its IMDb ID.
- `status` `complete`, `winnersOn` `2026-11-30`, no stale "winners are announced" note.
- `npm run data:check` passes and the rerun in step 5 leaves the file unchanged.
- **Report → 14.1** is filled.

### 14.2 Second-source cross-check (NIM MiniMax M3.1 Flash)

Don't trust 14.1's report; work from the edition file and the sources.

1. Find the Gotham's own winners announcement (thegotham.org, or a trade report such as Deadline or Variety if the Gotham's site doesn't list them) and note its URL.
2. For each of the three categories, compare the winners in that source with the `won` rows in `data/editions/gotham/2026.json`: same film, nothing missing, nothing extra.
3. For each winner, open `https://www.imdb.com/title/<id>/` (or check `data/movies/2026.json`) and confirm the title, year and director match the film the Gotham named.
4. Write **Report → 14.2**: a table (category, winner per source, winner in the file, IMDb ID checked, match yes/no) and the source URL. Change no data file: a mismatch goes in the table with what the source says, for 14.R to settle.
5. Commit only this brief and the plan row.

Done when:
- All three categories are compared against a source that isn't Wikipedia, with its URL.
- Every winner's IMDb ID was checked against title, year and director.
- **Report → 14.2** is filled, mismatches named.

### 14.3 Load `test` and the production report (Sol Max)

1. Settle any mismatch 14.2 names: check it against the Gotham's source yourself and fix the edition file only if the source proves it wrong. Note the outcome under **Report → 14.3**.
2. `npm run race:check -- --target test` (it should list only this edition's writes), then `npm run load -- --target test --dry-run` and `npm run load -- --target test`. `race:check -- --target test` now says clean.
3. Write `npm run race:check -- --target production` (read-only) into **Report → 14.3**: the New results and every chance that moves, film by film.

Done when:
- 14.2's mismatches are settled with a source, or there were none.
- `test` holds the winners and `race:check -- --target test` says clean.
- **Report → 14.3** has the production report.

### 14.R Check Phase 14 and score the free models (other family)

Check the work against the sources, not against its own report:
- Open Wikipedia and one Gotham-side source yourself; every winner, every IMDb ID (title, year, director).
- Rerun 14.1 step 1: no diff.
- Every move in 14.3's report is in Picture, International Feature or Documentary, and every film that moves up is a Gotham winner or nominee (or loses ground to one).
- Run the full Playwright suite once (`npm run test:e2e`): a spec that counts Gotham winners may change only to a count that matches the source; anything else becomes a `14.F1` row.
- **NIM scorecard** (the owner wants to see how the free models did): for 14.1 and 14.2, say whether NIM finished it or the run retried on Opus (`.autorun-logs`), how long it took, what it got right, what it got wrong or skipped against its Done when, whether it stayed inside its files, and a one-line verdict: would you give that model this kind of row again?

Done when:
- Every winner checked against both sources, differences fixed.
- The e2e suite passes, or the failures not caused by the environment have `14.F` rows.
- **Report → 14.R** holds the result and the NIM scorecard.

## Report

### 14.1 Winners

Ran `critics.ts --award gotham --years 2026 --refresh` then `imdb.ts` (same order). Both scripts read the winners off Wikipedia/IMDb; the file's four `won` rows match the bold rows on Wikipedia's 2026 page, each by IMDb ID:

| Category | Film | IMDb ID |
|---|---|---|
| picture (Best Feature) | The Invite | tt14173636 |
| international (Best International Feature, tie) | Ben'Imana | tt38820979 |
| international (Best International Feature, tie) | Possible Love | tt37803364 |
| documentary (Best Documentary Feature) | A Fox Under a Pink Moon | tt18163224 |

The international tie is real (the page marks both `(tie)`); both winners kept. Gotham's other prizes (Best Director, Breakthrough Director, acting, screenplay, tributes) have no category in `data/awards.json` and were left out by design.

- `status` `loaded` (the only winners-in value; `complete` isn't a data value), `winnersOn` `2026-11-30` read off the page, the "winners are announced" note removed. All 26 nominees unchanged, no film swapped or added (0 new films).
- `npm run data:check` passes (1 pre-existing 2025 warning). No script changed, so no vitest run.
- Rerun of both scripts: the edition file is byte-identical (md5 checked).
- Unresolved the scripts printed:
  - `kept the filed IMDb ID: Filipiñana (Q137836697) is filed as tt38268539; Wikidata now gives tt29512008` — the script kept the filed ID; no file change. For 14.2.
  - `international has 2 winners (a tie, if the page says so)` / `IMDb gives international 2 winners (a tie?)` — the tie is confirmed on the page; both kept.
  - `winners agree in 3 of 3 categories; nominee lists agree in 2 of 3` — the international nominee lists differ by ID only (same ten titles both sources); for 14.2's ID check.

### 14.2 Cross-check

### 14.3 Load and production report

### 14.R Check and NIM scorecard
