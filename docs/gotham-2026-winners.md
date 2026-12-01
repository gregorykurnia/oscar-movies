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

Second source: [TheWrap, "Gotham Awards 2026: Complete List of Winners"](https://www.thewrap.com/industry-news/awards/gotham-awards-2026-complete-list-of-winners/) (30 Nov 2026, marks each winner `*WINNER`, says the international prize "was a tie"), agreeing with [The Big Lead's list](https://www.thebiglead.com/gotham-awards-results-2026-winners-list/). The Gotham's own sites had no winners on 1 Dec ([thegotham.org/press](https://thegotham.org/press) tops out at the 29 Nov "How to Watch" item; thegothamawards.org/history/film renders by script). Deadline, Variety, THR, IndieWire, Slant and Gold Derby refuse automated reads. IMDb pages refuse them too (403), so the IMDb check reads the IMDb API answers `imdb.ts` cached on 1 Dec (`.cache/imdb/imdb-title-<id>-*.json`).

| Category | Winner per TheWrap | Winner in the file | IMDb ID: title, year, director | Match |
|---|---|---|---|---|
| picture | The Invite (Olivia Wilde) | The Invite | tt14173636: The Invite, 2026, Olivia Wilde | yes |
| international (tie) | Ben'Imana | Ben'Imana | tt38820979: Ben'imana, 2026, Marie-Clementine Dusabejambo | yes |
| international (tie) | Possible Love | Possible Love | tt37803364: Possible Love, 2026, Lee Chang-dong | yes |
| documentary | A Fox Under a Pink Moon (Mehrdad Oskouei, Soraya Akhlaghi) | A Fox Under a Pink Moon | tt18163224: A Fox Under a Pink Moon, 2025, Mehrdad Oskouei and Soraya Akhlaghi | yes |

No winner missing, none extra; all other 22 nominees are `nominated` in the file and unmarked in the source.

For 14.3 / 14.R (no data file changed):
- **Filipiñana's ID (a nominee, not a winner):** IMDb answers the filed `tt38268539` with `tt29512008` (Filipiñana, 2026, Rafael Manuel), so IMDb has merged the filed ID into `tt29512008`. Same film; the filed ID is in `data/movies/2026.json` and the berlin, gotham, oscars and sundance 2026 editions. Not a Gotham result mismatch; whether to move the ID is 14.R's call.
- **A Fox Under a Pink Moon** is 2025 on IMDb but filed in the 2026 season; same film (title and both directors match). Year noted only.
- A search summary claimed Gold Derby marks All of a Sudden and Closure as winners; the page itself couldn't be read, and both readable lists mark those two as nominees only. Not counted as a source.

### 14.3 Load and production report

The Associated Press ceremony report confirms all four filed wins, including the international tie. The Gotham’s nominations list includes All of a Sudden and Closure, and the ceremony report confirms other films won their categories. [The Gotham nominations](https://thegotham.org/press/the-gothams-nominations-36th-edition/), [Associated Press ceremony coverage](https://apnews.com/article/58ce1867ff6913f502d5ba2820aa0ecc).

IMDb’s cached responses to `tt38268539` and `tt29512008` both identify Filipiñana (2026). Its Gotham nomination uses the filed ID shared by four editions. A Fox Under a Pink Moon has a 2025 release year on IMDb and won at the November 2026 Gotham ceremony. The edition file needed no corrections.

On Neon `test`, the first race check and the dry run showed the same five Gotham writes. The load applied all five in one transaction and recomputed 301 accuracy categories and 2,364 prediction rows. The follow-up race check reported clean. Cache refresh received `ECONNREFUSED` because the test app on port 3100 was stopped. `data:check` passed with the existing missing-country warning for Disposable Humanity.

#### Production forecast

`npm run race:check -- --target production` previewed five writes for Gotham 2026. The edition moves from `partial` to `loaded`, sets `winnersOn` to `2026-11-30`, and clears the pending-results note. There are zero new or removed result rows. Four existing nominations become wins.

| Category | Film | IMDb ID |
|---|---|---|
| Best Feature | The Invite | `tt14173636` |
| International Feature (tie) | Ben'Imana | `tt38820979` |
| International Feature (tie) | Possible Love | `tt37803364` |
| Documentary Feature | A Fox Under a Pink Moon | `tt18163224` |

The report lists 30 changes by film and category. All are in the 2026 season.

```text
Chances in 2026 that move (% to win; % to be nominated):
  Documentary Feature
    A Fox Under a Pink Moon: nominated 15% → 20% (+5)
    To Hold A Mountain: nominated 32% → 31% (-1)
    One in a Million: nominated 13% → 12% (-1)
    14th: nominated 15% → 14% (-1)
    Everybody To Kenmure Street: nominated 15% → 14% (-1)
    The History of Concrete: win 2% → 1% (-1)
    You Can See Everything: win 23% → 22% (-1)
  International Feature
    Possible Love: win 11% → 16% (+5); nominated 11% → 14% (+3)
    Ben'Imana: win 1% → 2% (+1); nominated 6% → 8% (+2)
  Best Picture
    The Invite: win 4% → 12% (+8); nominated 45% → 72% (+27)
    Woman Unknown: nominated 59% → 57% (-2)
    Minotaur: nominated 43% → 41% (-2)
    I Play Rocky: win 8% → 7% (-1); nominated 76% → 74% (-2)
    Being Heumann: win 8% → 7% (-1); nominated 76% → 74% (-2)
    Dreams in Nightmares: nominated 45% → 44% (-1)
    The Dreamed Adventure: win 2% → 1% (-1); nominated 23% → 22% (-1)
    Fjord: win 7% → 6% (-1); nominated 60% → 59% (-1)
    Possible Love: nominated 28% → 27% (-1)
    La bola negra: win 9% → 8% (-1)
    Yellow Letters: nominated 20% → 19% (-1)
    Salvation: nominated 28% → 27% (-1)
    Josephine: win 9% → 8% (-1); nominated 48% → 47% (-1)
    Paper Tiger: nominated 45% → 44% (-1)
    Club Kid: nominated 45% → 44% (-1)
    Teenage Sex and Death at Camp Miasma: nominated 45% → 44% (-1)
    Clarissa: nominated 45% → 44% (-1)
    Primetime: nominated 45% → 44% (-1)
    Mouse: nominated 45% → 44% (-1)
    The Debut: nominated 45% → 44% (-1)
    Your Mother Your Mother Your Mother: nominated 45% → 44% (-1)
```

### 14.R Check and NIM scorecard

Checked 2026-12-01 against the sources, not the earlier reports. **Result: all four wins are right; no data change; e2e 151 of 151 passed.**

| Category | Wikipedia (bold) | Trade source (TheWrap) | File (`won`) | IMDb: title, year, director | OK |
|---|---|---|---|---|---|
| picture | The Invite | The Invite *WINNER | The Invite | tt14173636: The Invite, 2026, Olivia Wilde | yes |
| international | Ben'Imana (tie) | tie: Ben'Imana | Ben'Imana | tt38820979: Ben'imana, 2026, Marie-Clementine Dusabejambo | yes |
| international | Possible Love (tie) | tie: Possible Love | Possible Love | tt37803364: Possible Love, 2026, Lee Chang-dong | yes |
| documentary | A Fox Under a Pink Moon | A Fox Under a Pink Moon | A Fox Under a Pink Moon | tt18163224: A Fox Under a Pink Moon, 2025, Mehrdad Oskouei, Soraya Akhlaghi | yes |

- **Sources:** [Wikipedia](https://en.wikipedia.org/wiki/Gotham_Independent_Film_Awards_2026) (ceremony "November 30, 2026"; 10 + 1, 8 + 2, 4 + 1 nominees, same as the file's 11/10/5) and [TheWrap](https://www.thewrap.com/industry-news/awards/gotham-awards-2026-complete-list-of-winners/) (30 Nov, "a tie between 'Ben'Imana' and 'Possible Love'"). The Gotham's own [press page](https://thegotham.org/press) still has no winners (latest item 29 Nov); the AP link could not be read. Deadline's ceremony story, read by 14.2's NIM run, also names The Invite. IMDb from the research scripts' saved IMDb answers of 1 Dec.
- **File:** `status` `loaded`, `winnersOn` `2026-11-30`, `note` empty; 26 rows, 4 `won`.
- **Rerun of 14.1 step 1** (`critics.ts`, then `imdb.ts`, both `--refresh`): `gotham/2026.json` and `movies/2026.json` byte-identical (md5); the same two "to look at" lines (Filipiñana's ID, the tie).
- **Filipiñana:** IMDb has merged the filed `tt38268539` into `tt29512008` (Filipiñana, 2026, Rafael Manuel). Same film, a nominee only; the filed ID stays (agrees with 14.3), since moving it touches five files and the database keys. Revisit only if IMDb stops answering the old ID.
- **Chance moves (14.3's report):** all 30 are in Documentary (7), International Feature (2) or Best Picture (21). The four that move up are exactly the four Gotham winners; every other film moves down 1–2 points. `race:check --target test` now: nothing to write, none move, clean. A fresh read-only `race:check --target production` was refused by this session's permission check, so the production list is 14.3's, checked by reading; the owner's step 5 run prints it again before it writes.
- **e2e:** `npm run test:e2e` once, on port 3110 (3100 belonged to another project's server): 151 passed in 6.9 min. No spec changed, no 14.F rows.

#### NIM scorecard

| | 14.1 · NIM Step 5 Preview | 14.2 · NIM MiniMax M3.1 Flash |
|---|---|---|
| Finished? | Yes, on NIM, no retry | No: stopped after 110 min and 212 turns with nothing written ("no signal"); the retry on Opus 5.5 High did it in 3.4 min ($0.83) |
| Time | 20 min, 26 turns, $0 | 110 min, $0 (plus the retry) |
| Got right | All four wins and the tie, by IMDb ID; `winnersOn`; note cleared; 26 nominees untouched; data check; rerun byte-identical (I repeated it). Caught a brief error: wrote `loaded`, since `complete` isn't a value the app reads. Flagged Filipiñana's ID for 14.2 | Found real non-Wikipedia sources on its own (Deadline through its site's JSON feed, the Gotham's awards feed showing winners not yet published) and read IMDb's records for every winner |
| Wrong or skipped | Nothing against its Done when | Never wrote **Report → 14.2** or ticked its row: twice said "now writing the report", then went back to scripting side questions (the Filipiñana merge, nominee IDs) its brief didn't ask for |
| Stayed in its files | Yes: the edition file, this brief, the plan row; no database, `.env*` or marks | Yes: only nine scratch scripts in the gitignored `.cache/`; no data, database, `.env*` or marks. Fetched with a browser-like user agent |
| Again? | **Yes**, for "run the scripts, check, write a short report" rows | **No** for open research and cross-checks; at most a closed job with a table to fill and nothing to look up |

The runner let 14.2 run 110 min; it was restarted on an updated runner at 07:24 (`NIM_TASK_MINUTES` 60 there), so the next NIM row should be cut at an hour.
