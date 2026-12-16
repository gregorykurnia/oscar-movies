import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getLatestLists } from "@/data/critic-lists";
import { listsQuery, parseListsQuery, type ListsQuery } from "@/lib/critic-lists";

type Props = { searchParams: Promise<ListsQuery> };

export default function Page(props: Props) {
  return <Suspense fallback={null}><Latest {...props} /></Suspense>;
}

async function Latest({ searchParams }: Props) {
  await connection();
  const { sort, filter } = parseListsQuery(await searchParams);
  return redirect(`/lists/${await getLatestLists()}${listsQuery(sort, filter)}`);
}
