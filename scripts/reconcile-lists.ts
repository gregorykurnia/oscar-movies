import { readFileSync } from "node:fs";
import { listsFileSchema } from "../src/lib/data-files";
import { reconcileLists } from "./lib/reconcile-lists";

const [season, doc] = process.argv.slice(2);
if (!/^\d{4}$/.test(season) || !doc) throw new Error("Usage: tsx scripts/reconcile-lists.ts YEAR DOC.txt");
const file = listsFileSchema.parse(JSON.parse(readFileSync(`data/lists/${season}.json`, "utf8")));
if (file.season !== Number(season)) throw new Error("Wrong season in file");
console.log("Reconciled", reconcileLists(readFileSync(doc, "utf8"), file));
