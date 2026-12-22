/** Which versions of wsctl the tables were made for, as `Versions` has written it down. */
import { Effect, String } from "effect";

import type { Update } from "#domain/Health";

import { Database } from "./database/Database.ts";
import type { versions } from "./database/schema/index.ts";

export type Version = Pick<typeof versions.$inferSelect, "version" | "commit">;

/** What tells a version from others. Between two releases that is the commit. */
export const nameOf = ({ commit, version }: Version): string =>
  commit === null ? version : `${version} (${String.slice(0, 7)(commit)})`;

/** The last two, the newest first. */
export const latest = Database.use(({ read }) => read.query.versions.findMany({ orderBy: { id: "desc" }, limit: 2 }));

/** Which one is the last. It asks for no more, so that any other version that has changed this table can be told apart. */
export const newest = Database.use(({ read }) =>
  read.query.versions.findFirst({ orderBy: { id: "desc" }, columns: { id: true } }),
).pipe(Effect.map((version) => version?.id));

/** From which version an update led to another, or nothing if it was one of plugins only. */
export const cameFrom = (before: Version, now: Version): string | null =>
  nameOf(before) === nameOf(now) ? null : nameOf(before);

/** When wsctl or its plugins were last updated, if they ever were. */
export const lastUpdate = Effect.map(Effect.orDie(latest), ([last, before]): Update | null =>
  last === undefined || last.backup === null || before === undefined
    ? null
    : { from: cameFrom(before, last), to: nameOf(last), at: last.at, backup: last.backup },
);
