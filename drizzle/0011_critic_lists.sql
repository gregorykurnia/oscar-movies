CREATE TABLE "critic_list_entries" (
	"list_id" integer NOT NULL,
	"movie_id" integer NOT NULL,
	"rank" smallint,
	CONSTRAINT "critic_list_entries_list_id_movie_id_pk" PRIMARY KEY("list_id","movie_id"),
	CONSTRAINT "critic_list_rank" CHECK ("critic_list_entries"."rank" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "critic_lists" (
	"id" serial PRIMARY KEY NOT NULL,
	"season" smallint NOT NULL,
	"slug" text NOT NULL,
	"outlet" text NOT NULL,
	"by" text NOT NULL,
	"url" text NOT NULL,
	"published_on" date NOT NULL,
	"ranked" boolean NOT NULL,
	"note" text,
	CONSTRAINT "critic_lists_season_slug_unique" UNIQUE("season","slug")
);
--> statement-breakpoint
ALTER TABLE "critic_list_entries" ADD CONSTRAINT "critic_list_entries_list_id_critic_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."critic_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "critic_list_entries" ADD CONSTRAINT "critic_list_entries_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "critic_list_entries_movie_idx" ON "critic_list_entries" USING btree ("movie_id");