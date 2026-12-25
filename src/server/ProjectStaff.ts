/** Those who work on projects, and who of them gets the next one. */
import { eq, inArray, max, ne, sql } from "drizzle-orm";
import { Array, Effect, Option, pipe, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import type { AdminId } from "#domain/Ids";
import { grants } from "#domain/Permission";

import { Database } from "./database/Database.ts";
import { admins, projects, projectStatuses } from "./database/schema/index.ts";
import { first } from "./Operation.ts";

/** Those who work on projects at all, by name. Only they can be given one, or be named in a message. */
export const workers = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findMany({
    where: { disabled: false },
    orderBy: { name: "asc", id: "asc" },
    columns: { id: true, name: true },
    with: { role: { columns: { permissions: true } } },
  });
  return pipe(
    found,
    Array.filter(({ role }) => grants(role.permissions, "projects")),
    Array.map(Struct.pick(["id", "name"])),
  );
}).pipe(Effect.withSpan("ProjectStaff.workers"));

/** Someone who works on projects, as a project or a task is given to them. */
export const worker = Effect.fnUntraced(function* (id: AdminId | null) {
  if (id === null) return null;
  return yield* Effect.fromOption(Array.findFirst(yield* workers, (each) => each.id === id)).pipe(
    Effect.mapError(() => new NotFound()),
  );
});

/** Someone to whom work was to be given at some time, or nobody if they do not work on projects any more. */
export const stillWorking = (id: AdminId | null) =>
  worker(id).pipe(
    Effect.map((found) => found?.id ?? null),
    Effect.orElseSucceed(() => null),
  );

/** Who is responsible for the fewest open projects, and of several of them whoever has waited longest for one. */
export const leastBusy = Effect.gen(function* () {
  const { read } = yield* Database;
  const least = yield* first(
    read
      .select({ id: admins.id })
      .from(admins)
      .leftJoin(projects, eq(projects.assigneeId, admins.id))
      .leftJoin(projectStatuses, eq(projectStatuses.id, projects.status))
      .where(inArray(admins.id, Array.map(yield* workers, Struct.get("id"))))
      .groupBy(admins.id)
      .orderBy(
        sql`count(*) filter (where ${ne(projectStatuses.meaning, "done")})`,
        sql`${max(projects.createdAt)} nulls first`,
        admins.id,
      )
      .limit(1),
  );
  return Option.getOrNull(Option.map(Option.fromNullishOr(least), Struct.get("id")));
});
