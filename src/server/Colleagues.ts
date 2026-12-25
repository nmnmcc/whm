/** The administrators: to whom work can be given, and who is there. */
import { eq, gt, sql } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { AdminId } from "#domain/Ids";
import { grants } from "#domain/Permission";
import type { QueueKind } from "#domain/Vocabulary";
import { needsOfWaiting } from "#domain/Workbench";

import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import { admins, sessions } from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as Sessions from "./Sessions.ts";

/** Those who may see what waits of a kind. A to-do is seen by whoever has to do it, so everybody can have one. */
export const able = Effect.fn("Colleagues.able")(function* (kind: QueueKind) {
  const { read } = yield* Database;
  const needed = needsOfWaiting[kind];
  const found = yield* read.query.admins.findMany({
    where: { disabled: false },
    columns: { id: true, name: true },
    with: { role: { columns: { permissions: true } } },
    orderBy: { name: "asc" },
  });
  return Array.flatMap(found, ({ role, ...colleague }) =>
    needed === "any" || grants(role.permissions, needed) ? [colleague] : [],
  );
});

/** The one to whom something is given. Whoever may not see it would never learn of it. */
export const requireAble = Effect.fn("Colleagues.requireAble")(function* (id: AdminId, kind: QueueKind) {
  const one = Array.findFirst(yield* able(kind), (colleague) => colleague.id === id);
  return yield* Effect.fromOption(one).pipe(Effect.catch(() => refuse("not_for_assignee")));
});

/** Somebody to whom something was to be given at some time, or nobody if they may not see it any more. */
export const still = Effect.fn("Colleagues.still")(function* (id: AdminId | null, kind: QueueKind) {
  return Array.some(yield* able(kind), (colleague) => colleague.id === id) ? id : null;
});

/** Those who are there, as everybody in an office sees who else is. */
export const present = Effect.gen(function* () {
  // Sessions do not tell that they are used, so this is asked each time.
  yield* beyond;
  const { read } = yield* Database;
  const seenAt = sql`max(${sessions.seenAt})`.mapWith(sessions.seenAt);
  return yield* read
    .select({ id: admins.id, name: admins.name, seenAt })
    .from(sessions)
    .innerJoin(admins, eq(admins.id, sessions.adminId))
    .where(gt(sessions.seenAt, yield* Sessions.lately))
    .groupBy(admins.id)
    .orderBy(admins.name);
}).pipe(Effect.withSpan("Colleagues.present"));
