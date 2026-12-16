import { connection } from "next/server";
import { FilterChips } from "@/components/chip/FilterChips";
import { EmptyState } from "@/components/empty-state/EmptyState";
import { FilmList, FilmRow } from "@/components/film-row/FilmRow";
import { FilmMarks } from "@/components/marks/MarksProvider";
import { PageHeader } from "@/components/page-header/PageHeader";
import { Segmented } from "@/components/segmented/Segmented";
import { TextLink } from "@/components/text-link/TextLink";
import { YearSwitcher } from "@/components/year-switcher/YearSwitcher";
import { getCriticLists } from "@/data/critic-lists";
import { getMarks } from "@/data/watch-list";
import {
  byline, listCount, listFigures, listsQuery, orderFigures, parseListsQuery,
  SORTS, sortKeys, statsParts, type ListsQuery,
} from "@/lib/critic-lists";
import { formatDate } from "@/lib/format";
import { keepMarked, MARK_FILTER_LABELS, MARK_FILTERS, markSets } from "@/lib/mark-filter";
import { LIVE_YEAR, OLDEST_YEAR, yearRange } from "@/lib/years";

type SeasonData = Awaited<ReturnType<typeof getCriticLists>>;

export async function ListsPage({ season, query }: { season: number; query: Promise<ListsQuery> }) {
  await connection();
  const [{ lists, excluded }, marks, params] = await Promise.all([getCriticLists(season), getMarks(), query]);
  const { sort, filter } = parseListsQuery(params);
  const path = `/lists/${season}`;
  const shown = orderFigures(keepMarked(listFigures(lists), filter, markSets(marks), (row) => row.film.id), sort);
  const header = (
    <PageHeader
      title="Critics' lists"
      className="md:items-baseline!"
      sub={lists.length ? `${listCount(lists.length)}, as of ${formatDate(new Date(lists[0].publishedOn))}` : null}
      actions={
        <YearSwitcher year={season} years={yearRange(LIVE_YEAR, OLDEST_YEAR)} liveYear={LIVE_YEAR}
          href={`/lists/{year}${listsQuery(sort, filter)}`} />
      }
    />
  );

  if (!lists.length) {
    return (
      <>
        {header}
        <EmptyState className="mt-10" title={`No critics' lists loaded for ${season}.`} />
      </>
    );
  }

  return (
    <>
      {header}
      <p className="mt-4 max-w-[68ch] text-small text-ink-muted">
        We show a film’s average rank only if at least five ranked lists include it. Only those ranks count.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 md:mt-7">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-caption text-ink-muted">Sort by</span>
          <Segmented label="Sort by" className="flex-wrap" items={sortKeys.map((key) => ({
            label: SORTS[key], href: path + listsQuery(key, filter), current: key === sort,
          }))} />
        </div>
        <FilterChips label="Filter" items={MARK_FILTERS.map((key) => ({
          label: MARK_FILTER_LABELS[key], href: path + listsQuery(sort, key === filter ? null : key), pressed: key === filter,
        }))} />
      </div>
      {shown.length ? (
        <FilmList className="mt-6 md:mt-7" columns={["minmax(0,1fr)", "84px"]}>
          {shown.map((row) => {
            const { film } = row;
            return (
              <FilmRow
                key={film.id}
                headingLevel={2}
                title={film.year === season ? film.title : `${film.title} (${film.year})`}
                flag={film.flag}
                reserveFlag
                href={`/movies/${film.slug}`}
                scores={film.scores}
                meta={
                  <span className="block text-balance text-ink">
                    {statsParts(row).map((part, i) => (
                      <span key={part}>{i > 0 ? " · " : null}<span className="whitespace-nowrap">{part}</span></span>
                    ))}
                  </span>
                }
                results={[]}
                marks={<FilmMarks movieId={film.id} title={film.title} />}
              />
            );
          })}
        </FilmList>
      ) : (
        <EmptyState className="mt-7" title="No films match"
          actions={<TextLink href={path + listsQuery(sort, null)} className="text-small">Show all films</TextLink>} />
      )}
      <Sources lists={lists} excluded={excluded} />
    </>
  );
}

function Sources({ lists, excluded }: SeasonData) {
  return (
    <section aria-labelledby="sources-h" className="mt-10 text-small [overflow-wrap:anywhere] md:mt-14">
      <h2 id="sources-h" className="text-section-phone leading-tight font-medium tracking-heading md:text-section">Sources</h2>
      <p className="mt-2 max-w-[68ch] text-ink-muted">
        First place earns 10 points, second earns 9 and so on down to 1 for tenth.
        Unranked lists split 55 points equally. Critics who publish their own lists may also vote in the polls.
      </p>
      <ul className="mt-5 border-t border-ink">
        {lists.map((source) => (
          <li key={source.id} className="flex items-baseline justify-between gap-4 border-b border-line py-3">
            <TextLink href={source.url}>{byline(source)}</TextLink>
            <time className="flex-none text-caption text-ink-muted" dateTime={source.publishedOn}>
              {formatDate(new Date(source.publishedOn))}
            </time>
          </li>
        ))}
      </ul>
      {excluded.length ? (
        <>
          <h3 className="mt-7 text-body font-medium">Lists left out</h3>
          <ul className="mt-3 grid gap-3">
            {excluded.map((item, i) => (
              <li key={i}>{byline(item)} <span className="text-ink-muted">· {item.reason}</span></li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
