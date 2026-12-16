import { TextLink } from "@/components/text-link/TextLink";
import { byline, listCount, movieSeasons, rankLabel, type Mention } from "@/lib/critic-lists";
import { CappedList } from "./CappedList";

const CAP = 8;

export function CriticsLists({ mentions }: { mentions: Mention[] }) {
  return movieSeasons(mentions).map(({ season, rows, total, average }) => {
    const items = rows.map((row) => (
      <li key={row.id} className="border-b border-line py-3 text-small text-balance [overflow-wrap:anywhere] last:border-b-0">
        <TextLink href={row.url}>{byline(row)}</TextLink>{" "}
        <span className="whitespace-nowrap text-ink-muted">· {row.rank === null ? "unranked" : `#${row.rank}`}</span>
      </li>
    ));
    return (
      <section key={season} aria-labelledby={`lists-${season}`} className="mt-10 md:mt-14">
        <h2 id={`lists-${season}`} className="text-section-phone leading-tight font-medium tracking-heading md:text-section">
          Critics&apos; lists
        </h2>
        <p className="mt-2 mb-4 text-small text-ink-muted">
          <TextLink href={`/lists/${season}`}>{season}</TextLink>: on {rows.length} of {listCount(total)}
          {average === null ? null : ` · avg rank ${rankLabel(average)}`}
        </p>
        <div className="border-t border-ink">
          {items.length > CAP ? (
            <CappedList head={items.slice(0, CAP)} rest={items.slice(CAP)} label={`Show all ${items.length} lists`} />
          ) : <ul className="border-b border-line">{items}</ul>}
        </div>
      </section>
    );
  });
}
