# Critics' top-ten lists

Phase 15 brief, approved by the owner on 2026-12-16 ("Go"). Before each task, read the rules and that task's row. Owner, 2026-12-15: "how to get these into the app with counts for the movies that has a few entries … and stuff like avg ranking and all", from the Google Doc "2026 Movie Rankings" (the owner keeps it; 32 outlets, 42 lists on 2026-12-15). Owner, 2026-12-16: "the other ones outside of top 10" (every film on any list shows, not only the ten with the most points; each list still counts only its own top ten: "i mean like the top 10s"); "if the films count as 2025, u can just mark it as 2025" (a film keeps its own year in the app, and counts in the season whose lists named it). A season is the lists' year: 2026 lists belong to the 2026 season (the 99th Oscars), whatever year the film has.

Red-teamed twice by Fable 5.2 Medium on 2026-12-16 (plan, then `--impl`); the fixes are in the rules and tasks below.

## Request and smallest design

1. **Data file** `data/lists/<season>.json`: one entry per list with outlet, critic or poll name, date, URL, `ranked` (true or false), an optional note, and its films in order: `{ rank | null, imdb | wd, title }`. Claude types it from the owner's doc when the owner says "update the lists". Films are matched by IMDb ID or QID, never by title, as in the award files. A film missing from `data/movies/` is added there under its real year (2025 stays 2025). A title is pinned from the outlet's own page (director, year), not the doc alone; the outlet's page wins when they disagree. One that still can't be pinned to one film (the Economist's "Dreams") goes in the file's `skipped` list with a reason. TV series, miniseries and shorts on a film list are skipped the same way.
2. **Counting rules** (applied when the file is typed, so the file is exactly what counts):
   - One critic, one vote: a critic's list reprinted elsewhere is entered once (Justin Chang: NPR's ranked list, not The New Yorker's). Syndicated copies (AP in the OC Register and Telegraph Herald, Esquire on Yahoo) aren't entered.
   - A poll (BFI, IndieWire, Film Comment) counts as one list, the same as a single critic.
   - A tie ("10 — A / B") gives both films that rank. A film listed twice in one list keeps its best rank (Time Out's La Bola Negra: #2).
   - A ranked list holds its top ten (ties can make it eleven). An unranked list (alphabetical or page order) is entered whole, as the doc has it (Vanity Fair 17, the Economist 15, the New Yorker's first ten). KPBS's staff favourites count as one unranked list.
   - Lists left out (syndicated copies, a critic's second outlet, lists not out yet such as The Guardian's countdown) go in the file's `excluded` list with the reason, so the page can name them.
3. **Figures per film** (computed on read; one season is about 100 films and 40 lists):
   - **Lists**: how many named it.
   - **Points**, the default order: rank 1 = 10 … rank 10 = 1, so a ranked list gives out 55 (a tie at #10 gives both films 1). An unranked list of n films gives each 55/n (Vanity Fair: 3.2 each), so no list weighs more than another. Ties by Lists, then title.
   - **Average rank** over its ranked lists, one decimal. Shown and sorted only with 5 or more ranked lists ("–" otherwise), so a film on three lists doesn't outsort one on thirty. The page says it compares films only among the lists that named them.
   - **#1s.**
4. **Page** `/lists/[season]` (`/lists` → current season), "Critics' lists", in the main nav after Festivals. Every film on any list, in the shared film row (flag, scores, marks) with a stats line: "242.5 points · 34 lists · avg rank 3.4 · 8 #1s". Points show one decimal only when not whole; "1 list"; no "#1s" part at zero; no avg rank part under five ranked lists. It wraps under the title at 390, never truncates. The film's year shows beside its title when it differs from the season. Sort: Points, Lists, Average rank (lowest first; films without one at the end, by points), #1s. The page opens on the latest season that has a lists file, so in January it still shows 2026. Filter: the usual mark filter (unwatched, want to watch). The header reads "41 lists, as of 15 Dec" (the latest list date). A sources list at the foot names every list with its link and date, then the left-out ones with their reasons, and says that critics who publish their own list may also vote in the polls. No lists for a season: "No critics' lists loaded for 2025."
5. **Movie page:** a "Critics' lists" section per season when the film is on any (a UK release can put a film on two seasons' lists): "2026: on 34 of 41 lists · avg rank 3.4", then each list with its rank, best first ("Variety, Owen Gleiberman · #1"; unranked: "Vanity Fair staff · unranked"), the first eight shown and the rest behind the existing Show all row.
6. **Kept out:** the lists don't feed the Oscar chances, accuracy or the year grid (no past seasons to test them against).

Left out (follow-ups for the owner to pick): earlier seasons' lists (to test whether they predict the Oscars), a counts badge on race rows, weighting polls by voters, a Watch list sort by points.

## Storage

Two new tables, additive migration: `critic_lists` (id, season, slug, outlet, by, url, published_on, ranked, note) and `critic_list_entries` (list_id → cascade, movie_id → restrict, rank smallint null, unique per list and movie). The loader treats `data/lists/` like editions: one transaction, a list's entries replaced on reload, a second run plans nothing. A list removed from the file is deleted with its entries; a missing or empty season file stops the load instead of deleting the season. List slugs are unique per season (`<outlet>-<critic>`, or `<outlet>-poll` / `<outlet>-staff`). Films and marks are untouched, so no marks backup format change. The production migration is an owner step.

Why tables, not a JSON file read by the page (weighed after the red team): a JSON file would ship with the code, so each "update the lists" would need a release. Loaded into the database, an update goes live with a data load, like a race update.

## Updating the lists

When the owner says "update the lists": read the doc with the Google Drive connector (if it isn't connected, ask the owner to paste the doc, never type from memory), add the new lists to `data/lists/<season>.json` by the rules above, run `data:check`, load `test`, show the owner the new top 20 and the films that moved, and load production on their go. A paywalled outlet page is pinned from the doc and another source (Letterboxd, IMDb), and named in the commit. `docs/update-the-race.md` links here.

## Tasks

| Task | What | Pick |
|---|---|---|
| 15.1 | [no look] Schema, test migration, Zod schema for `data/lists/`, loader (removed list deleted, empty file stops), `data:check` rules: a ranked list has ranks 1–10 on every entry and at most 12 entries, an unranked list has none, no film twice in a list, no critic in two lists of a season, every film resolves; unit and db tests | GPT-6.3 Astra Medium |
| 15.2 | [no look] Type `data/lists/2026.json` from the doc by the rules above, add missing films by ID, load `test`. Done when a reconciliation script (kept, rerun by each update) says every doc list is entered or in `excluded` and every doc row is an entry or in `skipped`, and the race, year grid and Watch list for 2025 and 2026 list the same films as before | GPT-6.3 Astra Medium |
| 15.3 | [look] Page, nav item, movie-page section, figures in a pure function tested on a fixed fixture, not the live file (a tie at #10, an unranked list of 17, 4 ranked lists showing "–", average rank sorting lowest first). Screenshots at 390 and 1280 of the page, a long-title row, a film with no scores or flag, and the movie section for the top film (capped) and a one-list film | GPT-6.3 Astra High |
| 15.4 | [no look] e2e on `test` with a fixture season (three lists, four films) whose order per sort is asserted, the mark filter, and the movie section | GPT-6.3 Astra Medium |
| 15.R | [look] Phase check: every distinct film's ID against its title, year and director; 20 entries against the outlets' pages; the top five's figures by hand; full e2e once | Opus 5.5 High |

**Owner steps after 15.R:** the production migration, then the production load of `data/lists/2026.json` (the live page is empty until then).

## 15.R check

2026-12-16, Opus 5.5 High. Evidence (logs, shots) in `screenshots/phase-15/15.R/`.

- **Film IDs (97):** 93 matched Wikidata by IMDb ID (title, director, year) and all 97 matched IMDb's title, year and type (every one a feature; no TV or shorts). The four Wikidata lacks were pinned from the outlets and the press: *Trauma or, Monsters All* (Larry Fessenden, The Ringer), *Cameron Winter at Carnegie Hall* (Paul Thomas Anderson, WBUR), *Filipiñana* (Rafael Manuel; kept on its filed ID, as in 14.R), *Fast* (Rob Tregenza, The New Yorker; IMDb's page was out of reach, so its director is matched by title, year and country only). Year gaps (Silent Friend, Remake, Dreams in Nightmares: festival year vs the app's release year) predate Phase 15.
- **Entries against outlets (31):** NPR (Chang, 10), Variety (Gleiberman and Lodge, 20) and The Ringer (Nayman, 11 with the #10 tie) match rank for rank.
- **Top five by hand:** You Can See Everything 240.04 points (27 ranked lists, rank sum 93 → 204, plus 36.04 from 7 unranked), 34 lists, avg 3.4, 8 #1s; All of a Sudden 141, 18, 3.2, 4; Possible Love 119.7, 18, 4.1, 3; Once Upon a Time in Harlem 107.3, 16, 5.0, 1; The Odyssey 106.7, 15, 3.1, 4. The test database read through the app's own code gives the same figures, and the page shows them.
- **Fixed:** whole-outlet polls read "BFI / Sight and Sound poll", like "Vanity Fair staff" (was "…, Poll").
- **Full e2e:** 144 passed, 7 failed, 1 skipped. Phase 15's specs pass. The 7 failures, and 2 unit and 1 db test, assert 2026 race data from before the 16 Dec shortlists and the December precursor loads (counts of 100 season films now 149, Washington DC and PGA no longer no_data, Fjord's chance, the shortlist label, a submissions filter): row 15.Rb.
- **For the owner:** an unranked list of fewer than ten gives each film more than a #1 (WBUR's Erin Trahan names three films: 18.3 points each, enough to put Once Upon a Time in Harlem above The Odyssey); a cap at 5.5 per film is one option. *De Gaulle* (Part I, from the Cannes lineup) carries the series' Wikidata ID and shows as "De Gaulle" next to "De Gaulle - Part II: Liberty".
