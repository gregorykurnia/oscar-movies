import type { ListsFile } from "../../src/lib/data-files";

// Keep the Doc's spelling in films[].title. The loader resolves only the ID.
function byline(line: string) {
  const name = line.replace(/ \(.+\)$/, "");
  if (/^(Staff List|Staff Favorites|IndieWire Staff|Film Editors’ Picks)$/.test(name)) return "Staff";
  if (/^Critics’? Poll$/.test(name)) return "Poll";
  return name;
}

const row = /^(\d*)\s*—\s+(.+)$/;
const heading = /^(.+) — [A-Za-z]+ \d{1,2}, (\d{4})$/;

/** Compare a fresh plain-text Drive export, independently of the catalog and loader checks. */
export function reconcileLists(doc: string, file: ListsFile) {
  const lines = doc.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const lists = [...file.lists];
  const excluded = [...file.excluded];
  const skipped = [...file.skipped];
  let entries = 0;
  let i = 0;
  while (i < lines.length) {
    const header = heading.exec(lines[i]);
    if (!header || Number(header[2]) !== file.season || !/^https?:\/\//.test(lines[i + 2] ?? ""))
      throw new Error(`Expected outlet, headline and URL near ${lines[i]}`);
    const outlet = header[1];
    i += 3;
    const start = i;
    while (i < lines.length && !heading.test(lines[i])) i++;
    const section = lines.slice(start, i);
    if (!section.some(line => row.test(line))) {
      const index = excluded.findIndex(x => x.outlet === outlet && !x.by);
      if (index < 0 || section.length !== 1) throw new Error(`Check exclusion for ${outlet}`);
      excluded.splice(index, 1);
      continue;
    }

    let j = 0;
    if (/^(Unranked,|Longer unnumbered lists:|Time Out’s page lists |No top 10:)/.test(section[j])) j++;
    while (j < section.length) {
      const by = byline(section[j++]);
      const label = `${outlet} / ${by}`;
      if (!row.test(section[j] ?? "") || row.test(by)) throw new Error(`Missing byline or rows for ${label}`);
      const omitted = excluded.findIndex(x => x.outlet === outlet && x.by === by);
      if (omitted >= 0) {
        excluded.splice(omitted, 1);
        while (row.test(section[j] ?? "")) j++;
        continue;
      }
      const index = lists.findIndex(x => x.outlet === outlet && x.by === by);
      if (index < 0) throw new Error(`Missing or repeated list: ${label}`);
      const [list] = lists.splice(index, 1);
      let next = 0;
      while (j < section.length) {
        const match = row.exec(section[j]);
        if (!match) break;
        j++;
        const rank = match[1] ? Number(match[1]) : null;
        for (const pick of match[2].split(" / ")) {
          const title = outlet === "KPBS" ? pick.replace(/ \(.+\)$/, "") : pick;
          const film = list.films[next];
          if (film?.title === title && film.rank === rank) {
            next++;
            entries++;
            continue;
          }
          const skip = skipped.findIndex(x => x.slug === list.slug && x.title === title);
          if (skip < 0) throw new Error(`${label}: check ${rank ?? "unranked"} ${title}`);
          skipped.splice(skip, 1);
        }
      }
      if (next !== list.films.length) throw new Error(`Extra film in ${label}: ${list.films[next].title}`);
    }
  }
  if (lists.length || excluded.length || skipped.length)
    throw new Error(`Unmatched in file: ${lists[0]?.slug ?? excluded[0]?.outlet ?? skipped[0]?.title}`);
  return { lists: file.lists.length, excluded: file.excluded.length, entries, skipped: file.skipped.length };
}
