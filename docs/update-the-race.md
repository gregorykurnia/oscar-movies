# Update the race

The routine for when the owner says **"update the race"** (product plan §3.12; two or three times a week from November to March). It adds the season's new results to `data/`, shows the owner what changes, and loads it. Files are the source (IMPLEMENTATION_PLAN.md §3.3); the loader is §3.5. A session runs it in about 15–30 minutes.

**The rule:** nothing reaches `production` until the owner has read the `race:check` report and said go. Results name IMDb IDs (or Wikidata QIDs); the loader resolves all supplied IMDb, Wikidata and TMDB IDs together, never by title. A result that can't be confirmed is left out, never guessed.

A research match reuses an app-added film's database row, keeping its local UUID, movie link, known IDs, marks, Watch list order and release notes. Reviewed research may update its metadata; its research-file slug can differ from the existing app link. Conflicting external IDs stop the whole load, even if another ID matches. Ordinary researched films still reject slug changes. Manual films with no external IDs remain separate, even with the same title/year; linking them later requires an explicit correction.

## 1. Start

- On `staging`, up to date (`CLAUDE.md`, session start).
- The season is the latest year in `data/editions/oscars/` (2026 for the 2026–27 season).
- `npm run race:check -- --target test` should say **clean** before anything is edited. If it lists writes, `test` is behind the files: load them first (step 4) so the report in step 3 shows only this update.

## 2. Find and add what's new

1. List the season's editions whose day has come and whose results aren't in yet: in `data/editions/<award>/<season>.json`, `status` `no_data` or `partial`, with `nominationsOn` or `winnersOn` today or earlier (or a date announced since the last update). The Oscars' own dates (shortlists in December, nominations in January) are in `data/editions/oscars/<season>.json`; if the Academy moves them, change them there. Load an Oscar shortlist on the day it comes out: until it is loaded, the live race still counts every submission while past seasons, lined up by date, already count only their shortlists.
2. Fetch the results with the award's research script, for the season only. Each writes the edition file and the facts of any new film, and prints what it couldn't resolve:

   | Awards | Command |
   |---|---|
   | Golden Globes, BAFTA, Actor Awards, PGA, DGA, Annie, Cinema Eye, European Film Awards, Spirit Awards, Satellite | `npx tsx scripts/research/majors.ts --award <slug> --years <season> --refresh` |
   | AFI Top 10 | `npx tsx scripts/research/afi.ts --years <season> --refresh` |
   | Cannes, Venice, Berlin, Sundance, TIFF | `npx tsx scripts/research/festivals.ts --award <slug> --years <season> --refresh` |
   | Oscars: Picture, Documentary, Animated (shortlists, nominations, winners) | `npx tsx scripts/research/oscars.ts --years <season> --refresh` |
   | Oscars: International submissions and shortlist | `npx tsx scripts/research/international.ts --years <season> --refresh`, then `oscars.ts --years <season> --offline` |
   | The 62 critics groups (Critics Choice, Gotham, IDA, Peabody and the rest) | `npx tsx scripts/research/critics.ts --award <slug> --years <season> --refresh` |
   | Gaps Wikipedia leaves: Cinema Eye's Audience Choice and Unforgettables (and Direction and Production before 2026), and every critics group | `npx tsx scripts/research/imdb.ts --award <slug>[,<slug>…] --years <season> --refresh`, **always after** `majors.ts` or `critics.ts` for the same award (they drop IMDb's rows) |
   | DOC NYC (Short List: Features in October or November, Winner's Circle) | `npx tsx scripts/research/docnyc.ts --years <season> --refresh` |

   Small critics groups have no Wikipedia page, so `imdb.ts` is their only source, and IMDb can lag an announcement by weeks: each update reruns it for every season edition still `no_data` or `partial`. A nominations date the script can't read off the page is typed into `scripts/research/sources/majors.json` (or `oscars.json`) from the award's own announcement; the scripts' headers say which. If Wikipedia doesn't have the results yet, wait for the next update: don't type them from news reports unless the owner asks, and then put the source URL in `sourceUrls`.

   **Typing from a post** (owner, 2026-12-24): the session types the results itself, since it has to check every row against the post anyway. Only for a big batch (about 15 editions or more), or when Claude and Codex are out of limits, a free model types them first: `scripts/research/free-type.sh <award>=<post url> …` (DeepSeek, then Muse Ember; one run at a time; it edits only those files). Then check every row against its post and add films the report left out before step 3.

   The IDA 2026 nominations were entered by hand from [IDA's 17 November announcement](https://www.documentary.org/news-blog/nominees-announced-42nd-annual-ida-documentary-awards). Skip both the critics and IMDb importers for IDA 2026 until IMDb lists these nominations.

   NYFCC, NBR, Atlanta (winners) and Kansas City (nominees) 2026 were typed by hand from Next Best Picture (2 Dec 2026, owner's request; URLs in each file's `sourceUrls`): `critics.ts` caps these groups at 2025 and would rewrite them as `no_data`. Don't run `critics.ts` for them for 2026; add the Kansas City winners (6 Dec) to its file by hand the same way, and run `imdb.ts` for them only once IMDb lists 2026 (it keeps existing rows).

   Critics Choice and Michigan 2026 nominees, and the IDA 2026 winners, were typed by hand on 5 Dec 2026 the same way (owner's request; URLs in `sourceUrls`). Don't run `critics.ts` for them for 2026; add their winners by hand (Michigan 7 Dec, Critics Choice 3 Jan 2027).

   Washington DC (nominees and winners), Los Angeles and Kansas City (winners) and the Golden Globe nominees for 2026 were typed by hand on 7 Dec 2026 the same way (owner's request; URLs in `sourceUrls`). Don't run `critics.ts` for the three critics groups for 2026. Don't run `majors.ts` for the Golden Globes 2026 until Wikipedia's "84th Golden Globes" page lists the nominees (until then it rewrites the file as `no_data`); add the winners (10 Jan 2027) by hand otherwise.

   The Michigan 2026 winners and the Seattle 2026 nominees were typed by hand on 8 Dec 2026 the same way (owner's request; URLs in `sourceUrls`). Don't run `critics.ts` for either for 2026; add the Seattle winners (14 Dec) by hand.

   The PGA 2026 Documentary nominees, the Chicago (CFCA) 2026 nominees and the AAFCA 2026 winners were typed by hand on 10 Dec 2026 the same way (owner's request; URLs in `sourceUrls`). Don't run `majors.ts` for PGA 2026 until Wikipedia's "38th Producers Guild of America Awards" page lists the nominees; until then, add the Theatrical and Animated nominees (8 Jan 2027) by hand next to the Documentary ones. Don't run `critics.ts` for Chicago or AAFCA for 2026; add the Chicago winners (10 Dec) by hand.

   The Austin, AWFJ and San Francisco Bay Area 2026 nominees were typed by hand on 11 Dec 2026 the same way (owner's request; URLs in `sourceUrls`). Don't run `critics.ts` for the three for 2026; add their winners by hand (San Francisco 13 Dec, Austin 17 Dec, AWFJ date not announced yet). The Chicago winners were typed by hand the same day; Chicago 2026 is `loaded`.

   The San Diego 2026 nominees and the Boston Society, Toronto (TFCA) and San Francisco Bay Area 2026 winners were typed by hand on 14 Dec 2026 the same way (owner's request; URLs in `sourceUrls`). Don't run `critics.ts` for the four for 2026; add the San Diego winners by hand (date not announced yet). Boston, Toronto and San Francisco 2026 are `loaded`.

   The St. Louis 2026 nominees were typed by hand on 14 Dec 2026 the same way. Don't run `critics.ts` for St. Louis for 2026; add its winners (the week after) by hand.

   The Indiana, Las Vegas and Florida 2026 nominees and the NY Online, Seattle, Southeastern and San Diego 2026 winners were typed by hand on 15 Dec 2026 the same way (owner's request; URLs in `sourceUrls`). Don't run `critics.ts` for the seven for 2026; add the Las Vegas and Florida winners (18 Dec) and the Indiana winners (21 Dec) by hand. The other four are `loaded`.

   On 20 Dec 2026 the same way (owner's request): the Satellite, London, Georgia, Online Female (OAFFC), Utah and Minnesota 2026 nominees, and the Phoenix CC (with its nominees), Dallas-Fort Worth, Austin, Florida, Las Vegas, Boston Online and Philadelphia 2026 winners. Don't run `critics.ts` for the twelve critics groups for 2026, and don't run `majors.ts` for Satellite 2026 until Wikipedia's "31st Satellite Awards" page lists the nominees; add the six groups' winners by hand. Minnesota's post lists no Documentary category, and Boston Online is winners only (its Top 10 isn't loaded).

   On 22 Dec 2026 the same way (owner's request): the St. Louis, Indiana, Online Female (OAFFC) and Phoenix FCS (winners only) 2026 winners. All four are `loaded`; don't run `critics.ts` for them for 2026. Philadelphia was already in and matches its post.

   On 24 Dec 2026 the same way (owner's request): the Black FCC 2026 winners (winners only; `loaded`) and the Greater Western New York 2026 nominees. Don't run `critics.ts` for either for 2026; add the Greater Western New York winners (9 Jan 2027) by hand. The New Jersey 2026 nominees were added the same day the same way: skip `critics.ts` for it too, and add its winners (31 Dec) by hand.

   The 99th Oscar shortlists (Documentary and International, 15 Dec 2026) came from `international.ts` and `oscars.ts` as above; the documentary films are matched by Wikidata QID in `sources/oscars.json`. Filipiñana's Wikidata item lists two IMDb IDs: the edition keeps `tt38268539` (the one in `data/movies/2026.json`), so after any `international.ts --refresh` for 2026, set it back if the script picked `tt29512008`.

3. Settle what the script printed: an unresolved film is found by a Wikidata search (title, year, director) or left out and named in the commit; a half-announced edition (nominees in, winners not) stays `partial` with a `note`.
4. `npm run data:check` must pass. For majors and festivals, the second-source checks (`npx tsx scripts/research/majors-check.ts`, `festivals-check.ts`) should agree too, once Wikipedia's category articles have caught up; a lag there is a note, not a blocker.

## 3. Read the report

```sh
npm run race:check -- --target test
```

It writes nothing. It prints:
- the load plan: counts per edition, and every change to an existing row (`update` and `delete` lines);
- **New results**, one per line (award, year, category, film, outcome);
- **Chances in <season> that move**: per Oscar category, each film whose % to win or % to be nominated changes by a whole point, as the race shows it (`new` for a film that becomes a contender);
- one line per other season that moves (finished seasons only move when a finished season's data changes, since each is history for the others).

Check it the way the owner will: every `delete` line is meant (a correction), no film moved category by mistake, and the chances move the way the new results suggest. A new result that moves nothing is normal early in the season: the engine weighs a result by what it meant at the same point of past seasons, so a nomination that past seasons hadn't had yet by this date carries no weight until they had.

## 4. Load `test`, then show the owner

1. `npm run load -- --target test --dry-run`, then `npm run load -- --target test`. `race:check -- --target test` now says clean.
2. Commit the data files on `staging` (`data/`, and `scripts/research/sources/` if a date was typed) and push, as `CLAUDE.md` says. The message names the editions and anything left out.
3. Show the owner the `race:check` report against production: `npm run race:check -- --target production` (read-only; it needs no `--yes-production`). Paste the New results and the moves, and say what was left out and why.

## 5. Load `production` (only after the owner says go)

1. `npm run load -- --target production --yes-production --dry-run`. It exports all personal data to `data/marks.json` first: marks, Watch list order, release notes and every app-created film's identity/snapshot, including unmarked films. It stops if the backup fails. Read the plan: it must match what the owner saw.
2. `npm run load -- --target production --yes-production`. One transaction, then predictions and accuracy are recomputed and the live site's cache is expired.
3. `npm run race:check -- --target production` says clean.
4. Commit `data/marks.json` ("Back up films and personal notes before the race update") and push.
5. Tell the owner: the editions loaded, the biggest moves, and that the race page shows them now. Data loads don't need a release: the live site reads the database.

In an unattended session, stop after step 4 and leave step 5 for the owner (`RUNNER: BLOCKED`).

## When nothing new is announced

When an Oscar eve passes (the day before the nominations or the ceremony) with no new results, run `npm run compute -- --target production --yes-production` so the eve snapshot is stored; the ceremony's results come in through this routine like any other.

## Sample dry run

`tests/fixtures/race-sample/tiff-2026.json` is a made-up correction of TIFF 2026 (People's Choice winner and runner-up swapped, Fjord added as a runner-up). It never goes into `data/`; it runs against a copy:

```sh
rm -rf .cache/race-sample && mkdir -p .cache/race-sample && cp -r data .cache/race-sample/
cp tests/fixtures/race-sample/tiff-2026.json .cache/race-sample/data/editions/tiff/2026.json
npm run race:check -- --target test --data .cache/race-sample/data
```

On `test`, 23 Oct 2026 (task 3.6):

```
race:check against test (files in .cache/race-sample/data/): 4 writes.
  tiff 2026: edition changed; results 1 new, 2 changed, 0 removed
Changes to existing rows:
  update  result tiff 2026 peoples-choice: I Play Rocky (tt11995650): outcome "runner_up" → "won"
  update  result tiff 2026 peoples-choice: La bola negra (tt35511966): outcome "won" → "runner_up"
New results:
  tiff 2026 peoples-choice: Fjord (tt35410859), runner_up
Chances in 2026 that move (% to win; % to be nominated):
  Best Picture
    Fjord: win 14% → 24% (+10); nominated 97% → 99% (+2)
    La bola negra: win 18% → 12% (-6); nominated 99% → 98% (-1)
    I Play Rocky: win 14% → 16% (+2); nominated 98% → 99% (+1)
    ...
race:check: 4 writes waiting. Load them with npm run load -- --target test (dry run first).
```

(The edition's note line and the zero-count lines are left out above.) Nothing was loaded; `race:check -- --target test` on the real `data/` still said clean.
