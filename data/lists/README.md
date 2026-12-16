# Critics’ lists

Use one `<season>.json` per year. Follow the [counting rules](../../docs/critics-lists.md)
and the [file schema](../../src/lib/data-files.ts) (`listsFileSchema`).

- `season` is the four-digit year in the filename.
- `lists` holds the votes. Each has a unique `slug`, `outlet`, `by`, `publishedOn`
  (YYYY-MM-DD), `url`, `ranked`, optional `note` and ordered `films`.
  Use the critic’s name for `by`, or `Poll` or `Staff` for collective votes.
- Each film has a `title`, exactly one of `imdb` or `wd`, and a `rank` from 1 to 10
  (ties allowed) or `null` on unranked lists. Match by ID across all movie years.
- `skipped` records omitted films with the list’s `slug`, `title` of the film and `reason`.
  `excluded` records omitted lists with `outlet`, optional `by` and `reason`.
  Keep both arrays even when empty. They stay in the file.

Run `npm run data:check` before loading. A full load removes lists omitted from
a supplied season. It stops if a loaded season is missing or a file has no lists.

For each update, export the owner's Google Doc as plain text outside the repo
and run `npx tsx scripts/reconcile-lists.ts 2026 /path/to/rankings.txt` with the
season and fresh export. Keep the Doc's spelling in each list entry, even
when the catalog uses a different title. The script compares bylines, order,
ranks and ties, consuming one skipped record per omitted pick. An excluded
byline covers its whole list. Check film IDs against the sources separately.
