/** The tables of an installation: those of wsctl, and after them those of its plugins. */
import { Effect } from "effect";

import type { Migrations } from "#domain/Health";

import * as Postgres from "./database/Postgres.ts";
import * as Installed from "./plugins/Installed.ts";
import * as Tables from "./plugins/Tables.ts";

/** Brings all of them up to date, as a part of a transaction. */
export const run = Effect.andThen(
  Postgres.migrations,
  Effect.flatMap(Installed.all, (candidates) => Tables.migrations(candidates, Postgres.migrate)),
);

/** How many migrations the database has, and the names of those that it still lacks and of those of other versions. */
export const progress = Effect.gen(function* () {
  const own = yield* Postgres.progress;
  const others = yield* Effect.flatMap(Installed.all, (candidates) => Tables.progress(candidates, Postgres.progressOf));
  return {
    applied: own.applied + others.applied,
    pending: [...own.pending, ...others.pending],
    unknown: [...own.unknown, ...others.unknown],
  } satisfies Migrations;
}).pipe(Effect.withSpan("Migrations.progress"));
