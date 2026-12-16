import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListsPage } from "@/components/lists/ListsPage";
import { PageHeader } from "@/components/page-header/PageHeader";
import { RaceRowsSkeleton } from "@/components/skeleton/Skeleton";
import type { ListsQuery } from "@/lib/critic-lists";
import { LIVE_YEAR, OLDEST_YEAR, parseFilmYear, yearRange } from "@/lib/years";

type Props = { params: Promise<{ season: string }>; searchParams: Promise<ListsQuery> };

export function generateStaticParams() {
  return yearRange(LIVE_YEAR, OLDEST_YEAR).map((year) => ({ season: String(year) }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const season = parseFilmYear((await params).season);
  return { title: season ? `Critics' lists ${season}` : "Page not found" };
}

export default async function Page({ params, searchParams }: Props) {
  const season = parseFilmYear((await params).season);
  if (season === null) notFound();
  return (
    <Suspense fallback={<><PageHeader title="Critics' lists" /><RaceRowsSkeleton label="Loading lists" /></>}>
      <ListsPage season={season} query={searchParams} />
    </Suspense>
  );
}
