import { connection } from "next/server";
import { Suspense } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { buttonClasses } from "@/components/button/Button";
import { FilterChips } from "@/components/chip/FilterChips";
import { EmptyState } from "@/components/empty-state/EmptyState";
import { FilmList, FilmRow } from "@/components/film-row/FilmRow";
import { FilmMarks } from "@/components/marks/MarksProvider";
import { PageHeader } from "@/components/page-header/PageHeader";
import { Segmented } from "@/components/segmented/Segmented";
import { ShowAllRow } from "@/components/show-all/ShowAllRow";
import { RaceRowsSkeleton } from "@/components/skeleton/Skeleton";
import { StagePill } from "@/components/stage-pill/StagePill";
import { TextLink } from "@/components/text-link/TextLink";
import { cn } from "@/lib/cn";
import { filmMeta } from "@/lib/flags";
import { LINEUP_FESTIVAL_NAMES, LINEUP_FESTIVALS } from "@/lib/lineup";
import { RACE_CATEGORIES } from "@/lib/race";
import { formatChance } from "@/lib/race-chances";
import { getUsedPlatforms, getWantedPlatforms, getWatchList, getWatchedFilms, type StagedFilm, type WantedFilm } from "@/data/watch-list";
import {
  parseWatchQuery,
  parseWatchView,
  clearWatchFilters,
  debutText,
  festivalSections,
  filterFilms,
  filterQueue,
  filterWanted,
  hasWatchFilters,
  noWatchMatches,
  RELEASE_FILTERS,
  RELEASE_FILTER_LABELS,
  SEASON_LIMIT,
  sortWanted,
  sortWatchList,
  switchWatchView,
  todayInJakarta,
  WATCH_SORT_LABELS,
  WATCH_SORTS,
  WATCHED_SORTS,
  watchHref,
  watchPlatforms,
  wantedCount,
  type WatchQuery,
} from "@/lib/watch-list";
import { LIVE_YEAR } from "@/lib/years";
import { AddFilm } from "./AddFilm";
import { ReleaseEditor } from "./ReleaseEditor";
import { DragHandle, SortableWantList } from "./SortableWantList";
import { FilterMenu } from "./FilterMenu";
import { QueueButton } from "./QueueButton";
import { StarButton } from "./StarButton";

type Query = Record<string, string | string[] | undefined>;

// Film · Oscar stage · nominations · marks; sorted by % chance, a "To win" column joins after the stage.
const COLUMNS = ["minmax(0,1fr)", "132px", "104px", "84px"];
const CHANCE_COLUMNS = ["minmax(0,1fr)", "132px", "88px", "104px", "84px"];
// My order's Want to watch: the drag handle first (guide §8.3).
const HANDLE_COLUMNS = ["28px", ...COLUMNS];

// The "Show all" row's tail ("sorted by Oscar stage"); Oscar keeps its capital.
const SORTED_BY: Record<WatchQuery["sort"], string> = { mine: "Oscar stage", stage: "Oscar stage", chance: "% chance", nominations: "nominations", average: "average score", release: "Oscar stage" };

const filmCount = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "film" : "films"}`;

/**
 * Guide §8.3 film list for the Watch list (`/watch-list`): PageHeader, a toolbar with the sort as a
 * segmented control, then the "Watch queue" (wanted films the owner has lined up, in their own
 * order, whatever the sort), "Want to watch" (every other film marked, any year) and "Not watched yet, <year>
 * season" (the live season's films with no mark). `?view=watched` lists the watched films
 * instead. The view, sort and filters are in the address. The lists are read
 * when the page is visited and never change under a tap: unmarking a film leaves its row where
 * it is (the mark just shows off), and the film is gone on the next visit.
 */
export function WatchListPage({ query }: { query: Promise<Query> }) {
  return (
    <>
      <PageHeader
        title="Watch list"
        sub={<p>Your watch queue, the films you want to watch by release date, then the {LIVE_YEAR} season&apos;s contenders you haven&apos;t seen. Watched has the ones you have.</p>}
      />
      <AddFilm />
      <Suspense fallback={<RaceRowsSkeleton label="Loading the watch list" />}>
        <Lists query={query} />
      </Suspense>
    </>
  );
}

async function Lists({ query }: { query: Promise<Query> }) {
  // Wait for the request: the address and the marks are read per visit.
  await connection();
  const params = await query;
  return parseWatchView(params) === "watched" ? <WatchedList params={params} /> : <ToWatchLists params={params} />;
}

/** The view switch and the sort, then the filter group (`children`) on its own line. */
function Toolbar({ state, sorts, children }: { state: WatchQuery; sorts: readonly WatchQuery["sort"][]; children: React.ReactNode }) {
  const group = "flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-2";
  const label = "flex-none text-caption text-ink-muted max-md:basis-full";
  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 md:mt-7">
      <div className={cn(group, "basis-full")}>
        <span className={label}>Show</span>
        <Segmented
          label="Show"
          items={[
            { label: "To watch", href: watchHref(state.view ? switchWatchView(state, undefined) : state), current: !state.view },
            { label: "Watched", href: watchHref(state.view ? state : switchWatchView(state, "watched")), current: state.view === "watched" },
          ]}
        />
      </div>
      <div className={group}>
        <span className={label}>Sort by</span>
        <Segmented
          label="Sort by"
          className="min-w-0 max-md:flex-wrap max-md:overflow-visible"
          items={sorts.map((sort) => ({
            label: WATCH_SORT_LABELS[sort],
            href: watchHref({ ...state, sort }),
            current: sort === state.sort,
          }))}
        />
      </div>
      {children}
    </div>
  );
}

/** The filter group: Category, Festival and (once a festival is picked) Section, then a view's own (`children`). */
function Filters({ state, films, children }: { state: WatchQuery; films: StagedFilm[]; children?: React.ReactNode }) {
  const { festival, section } = state;
  return (
    <div role="group" aria-label="Filter" className="relative flex basis-full flex-wrap items-center gap-x-3 gap-y-2">
      <span className="text-caption text-ink-muted max-md:basis-full">Filter</span>
      <FilterMenu label="Category" caption="Show films in" choice={RACE_CATEGORIES.find((c) => c.slug === state.category)?.name ?? "All"} active={Boolean(state.category)} items={[
        { label: "All categories", href: watchHref({ ...state, category: undefined }), current: !state.category },
        ...RACE_CATEGORIES.map(({ slug, name }) => ({
          label: name, href: watchHref({ ...state, category: slug }), current: slug === state.category,
          caption: slug === "international" ? "Submitted by a country" : undefined,
        })),
      ]} />
      <FilterMenu label="Festival" caption="By the first festival it played" choice={festival ? LINEUP_FESTIVAL_NAMES[festival] : "All"} active={Boolean(festival)} items={[
        { label: "All festivals", href: watchHref({ ...state, festival: undefined, section: undefined }), current: !festival },
        ...LINEUP_FESTIVALS.map((slug) => ({
          label: LINEUP_FESTIVAL_NAMES[slug], href: watchHref({ ...state, festival: slug, section: undefined }), current: slug === festival,
        })),
      ]} />
      {festival ? (
        <FilterMenu label="Section" caption={`Sections at ${LINEUP_FESTIVAL_NAMES[festival]}`} choice={section ?? "All"} active={Boolean(section)} items={[
          { label: "All sections", href: watchHref({ ...state, section: undefined }), current: !section },
          ...festivalSections(films, festival).map((name) => ({ label: name, href: watchHref({ ...state, section: name }), current: name === section })),
        ]} />
      ) : null}
      {children}
      {hasWatchFilters(state) ? <TextLink href={watchHref(clearWatchFilters(state))} scroll={false} className="relative py-1.5 text-caption before:absolute before:-inset-x-1 before:-inset-y-1.5">Clear filters</TextLink> : null}
    </div>
  );
}

/** The films marked watched, any year (`?view=watched`). */
async function WatchedList({ params }: { params: Query }) {
  const watched = await getWatchedFilms(LIVE_YEAR);
  const parsed = parseWatchQuery(params, [], watched);
  const state = watched.length > 0 ? parsed : clearWatchFilters(parsed);
  const films = sortWatchList(filterFilms(watched, state), state.sort);
  return (
    <>
      <Toolbar state={state} sorts={WATCHED_SORTS}>
        {watched.length > 0 ? <Filters state={state} films={watched} /> : null}
      </Toolbar>
      <Section id="watched" title="Watched" count={wantedCount(films.length, watched.length, hasWatchFilters(state))}>
        {films.length > 0 ? (
          <Films films={films} sort={state.sort} />
        ) : watched.length > 0 ? (
          <NoMatches state={state} total={watched.length} />
        ) : (
          <EmptyState title="Nothing watched yet" headingLevel={3}>
            Tap the check on any film to put it here.
          </EmptyState>
        )}
      </Section>
    </>
  );
}

function NoMatches({ state, total }: { state: WatchQuery; total: number }) {
  return (
    <EmptyState title="No films match these filters" headingLevel={3} icon={Search}
      actions={<Link href={watchHref(clearWatchFilters(state))} scroll={false} className={buttonClasses()}>Clear filters</Link>}>
      {noWatchMatches(total, state)}
    </EmptyState>
  );
}

async function ToWatchLists({ params }: { params: Query }) {
  const [list, platforms, wantedPlatforms] = await Promise.all([getWatchList(LIVE_YEAR), getUsedPlatforms(), getWantedPlatforms()]);
  // The release lines read "Out" from today's date in Indonesia; the editor offers the platforms used before.
  const release = { today: todayInJakarta(), platforms };
  const choices = watchPlatforms(wantedPlatforms);
  const films = [...list.queue, ...list.want, ...list.unwatched];
  // Platform and Release narrow Want to watch only. Category, Festival and Starred also work for a queue on its
  // own. With neither list the filters aren't shown, so none applies.
  const parsed = parseWatchQuery(params, choices, films);
  const state = list.want.length > 0 ? parsed : {
    ...clearWatchFilters(parsed),
    ...(list.queue.length > 0 ? { category: parsed.category, festival: parsed.festival, section: parsed.section, starred: parsed.starred } : {}),
  };
  const filtered = hasWatchFilters(state);
  const clearHref = watchHref(clearWatchFilters(state));
  const queue = filterQueue(list.queue, state);
  const want = sortWanted(filterWanted(list.want, state, release.today), state.sort);
  const nothingStarred = state.starred && !list.want.some((film) => film.favorite) && !list.queue.some((film) => film.favorite);
  const unwatched = sortWatchList(filterFilms(list.unwatched, state), state.sort);
  // The season has no notes or stars: only Category and Festival narrow it, and any other filter hides it.
  const showSeason = !filtered || (!state.platform && !state.release && !state.starred && unwatched.length > 0);
  const shown = state.all ? unwatched : unwatched.slice(0, SEASON_LIMIT);
  const mine = state.sort === "mine" && !filtered;

  return (
    <>
      <Toolbar state={state} sorts={WATCH_SORTS}>
        {list.want.length > 0 || list.queue.length > 0 ? (
          <Filters state={state} films={films}>
            {list.want.length > 0 ? (
              <>
                <FilterMenu label="Platform" caption="Show films on" choice={state.platform === "none" ? "No platform" : state.platform ?? "All"} active={Boolean(state.platform)} items={[
                  { label: "All platforms", href: watchHref({ ...state, platform: undefined }), current: !state.platform },
                  ...choices.map((platform) => ({ label: platform, href: watchHref({ ...state, platform }), current: platform === state.platform })),
                  { label: "No platform", caption: "Films with no platform noted", href: watchHref({ ...state, platform: "none" }), current: state.platform === "none", separated: true },
                ]} />
                <FilterMenu label="Release" caption="Show films that are" choice={state.release ? RELEASE_FILTER_LABELS[state.release] : "All"} active={Boolean(state.release)} items={[
                  { label: "All", href: watchHref({ ...state, release: undefined }), current: !state.release },
                  ...RELEASE_FILTERS.map((value) => ({
                    label: RELEASE_FILTER_LABELS[value], href: watchHref({ ...state, release: value }), current: value === state.release,
                    caption: value === "out" ? "Released on or before today" : value === "coming" ? "A date after today" : "No date yet",
                  })),
                ]} />
              </>
            ) : null}
            <FilterChips label="Favorites" items={[{
              label: "Starred",
              pressed: Boolean(state.starred),
              href: watchHref({ ...state, starred: !state.starred }),
            }]} />
          </Filters>
        ) : null}
      </Toolbar>

      {queue.length > 0 ? (
        <Section id="queue" title="Watch queue" count={queue.length} hint={!filtered && queue.length > 1 ? "drag the handle to reorder" : undefined}>
          {filtered ? <Films films={queue} sort="mine" release={release} /> : (
            <SortableWantList
              key={queue.map((f) => f.film.id).join(",")}
              list="queue"
              films={queue.map((f) => ({ id: f.film.id, title: f.film.title, row: <Row film={f} sort="mine" handle release={release} /> }))}
              head={head("mine")}
              columns={HANDLE_COLUMNS}
            />
          )}
        </Section>
      ) : null}

      <Section id="want" title="Want to watch" count={wantedCount(want.length, list.want.length, filtered && list.want.length > 0)} hint={state.sort === "release" ? "by release date" : mine && want.length > 1 ? "drag the handle to reorder" : undefined}>
        {want.length > 0 && mine ? (
          // Keyed by the films, so a list read again (a film added) starts from the stored order.
          <SortableWantList
            key={want.map((f) => f.film.id).join(",")}
            films={want.map((f) => ({ id: f.film.id, title: f.film.title, row: <Row film={f} sort={state.sort} handle release={release} /> }))}
            head={head(state.sort)}
            columns={HANDLE_COLUMNS}
          />
        ) : want.length > 0 ? (
          <Films films={want} sort={state.sort} release={release} />
        ) : nothingStarred ? (
          <EmptyState title="Nothing starred yet" headingLevel={3} icon={Search}
            actions={<Link href={clearHref} scroll={false} className={buttonClasses()}>Clear filters</Link>}>
            Tap Star on a film to keep it here.
          </EmptyState>
        ) : filtered && (list.want.length > 0 || queue.length === 0) ? (
          <NoMatches state={state} total={list.want.length || list.queue.length} />
        ) : list.queue.length > 0 ? (
          <EmptyState title="Everything is in your queue" headingLevel={3}>
            Tap the bookmark on any other film to put it here.
          </EmptyState>
        ) : (
          <EmptyState title="Nothing marked yet" headingLevel={3}>
            Tap the bookmark on any film to put it here.
          </EmptyState>
        )}
      </Section>

      {showSeason ? <Section
        id="season"
        title={`Not watched yet, ${LIVE_YEAR} season`}
        count={wantedCount(unwatched.length, list.unwatched.length, filtered)}
        hint={(state.sort === "mine" || state.sort === "release") && unwatched.length > 1 ? "by Oscar stage" : undefined}
      >
        {unwatched.length > 0 ? (
          <>
            <Films films={shown} sort={state.sort} />
            {unwatched.length > shown.length ? <ShowAll total={unwatched.length} state={state} /> : null}
          </>
        ) : (
          <EmptyState title="Nothing left to watch" headingLevel={3}>
            Every film of the {LIVE_YEAR} season is watched or on your list, or its results aren&apos;t loaded yet.
          </EmptyState>
        )}
      </Section> : null}
    </>
  );
}

function Section({
  id,
  title,
  count,
  hint,
  children,
}: {
  id: string;
  title: string;
  count: number | string;
  /** After the count: how the section is ordered under My order. */
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-h`} className="mt-10 md:mt-12">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={`${id}-h`} className="text-section-phone leading-tight font-medium tracking-heading [overflow-wrap:anywhere] md:text-section">
          {title}
        </h2>
        <span className="pr-0.5 text-small text-ink-muted [contain:paint] max-md:basis-full">
          <span>{typeof count === "number" ? filmCount(count) : count}</span>
          {hint ? ` · ${hint}` : null}
        </span>
      </div>
      {children}
    </section>
  );
}

const head = (sort: WatchQuery["sort"]) => [
  "Oscar stage",
  ...(sort === "chance" ? [{ label: "To win", numeric: true as const }] : []),
  { label: "Nominations", numeric: true as const },
];

function Films({ films, sort, release }: { films: StagedFilm[]; sort: WatchQuery["sort"]; release?: ReleaseContext }) {
  return (
    <FilmList head={head(sort)} columns={sort === "chance" ? CHANCE_COLUMNS : COLUMNS}>
      {films.map((film) => (
        <Row key={film.film.id} film={film} sort={sort} release={release} />
      ))}
    </FilmList>
  );
}

type ReleaseContext = { today: string; platforms: string[] };

function Row({
  film: staged,
  sort,
  handle = false,
  release,
}: {
  film: StagedFilm | WantedFilm;
  sort: WatchQuery["sort"];
  /** My order's Want to watch: the row starts with its drag handle. */
  handle?: boolean;
  /** Watch queue and Want to watch rows only: the release editor, queue and star. */
  release?: ReleaseContext;
}) {
  const { film, stage, pill, categories, submittedBy, nominations, chance } = staged;
  const debut = debutText(staged.debut);
  const unknownResults = stage === null && categories.length === 0 && nominations === 0 && chance === null;
  return (
    <FilmRow
      headingLevel={3}
      title={film.title}
      href={`/movies/${film.slug}`}
      handle={handle ? <DragHandle /> : undefined}
      flag={film.flag}
      reserveFlag
      meta={<>{filmMeta({ year: film.year, categories, submittedBy })}{debut ? <span className="mt-0.5 block">{debut}</span> : null}</>}
      scores={film.scores}
      note={
        release && "releaseOn" in staged ? (
          <div className="flex flex-wrap items-start gap-x-5 gap-y-3 max-md:[&>div:first-child]:max-w-full">
            <ReleaseEditor
              movieId={film.id}
              title={film.title}
              releaseOn={staged.releaseOn}
              releaseTentative={staged.releaseTentative}
              platform={staged.platform}
              today={release.today}
              usedPlatforms={release.platforms}
            />
            {/* The marks sit at the top on phones. Use their width below the release line. */}
            <div className="-ml-2 flex min-w-0 flex-wrap items-start gap-x-2 gap-y-3 max-md:w-max max-md:max-w-[calc(100%+5rem)] max-md:shrink-0">
              <QueueButton movieId={film.id} title={film.title} queued={staged.queueRank !== null} />
              <StarButton movieId={film.id} title={film.title} favorite={staged.favorite} markVersion={staged.markVersion} />
            </div>
          </div>
        ) : undefined
      }
      winner={stage === "won"}
      results={[
        {
          label: "Oscar stage",
          value: pill ? <StagePill stage={pill} /> : <span className="text-ink-muted">{unknownResults ? "–" : "No Oscar result"}</span>,
          phoneHidden: unknownResults,
        },
        ...(sort === "chance"
          ? [{ label: "To win", value: chance === null ? <span className="text-ink-muted">–</span> : `${formatChance(chance)}%`, numeric: true, phoneHidden: unknownResults }]
          : []),
        { label: "Nominations", value: unknownResults ? <span className="text-ink-muted">–</span> : nominations, numeric: true, phoneHidden: unknownResults },
      ]}
      marks={<FilmMarks movieId={film.id} title={film.title} />}
    />
  );
}

function ShowAll({ total, state }: { total: number; state: WatchQuery }) {
  return (
    <ShowAllRow
      href={watchHref({ ...state, all: true })}
      scroll={false}
      label={`Show all ${filmCount(total)}`}
      rest={`sorted by ${SORTED_BY[state.sort]}`}
    />
  );
}
