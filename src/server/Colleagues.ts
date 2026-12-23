/** The administrators to whom work can be given. */
import { Array, Effect } from "effect";

import type { AdminId } from "#domain/Ids";
import { grants } from "#domain/Permission";
import type { QueueKind } from "#domain/Vocabulary";
import { needsOfWaiting } from "#domain/Workbench";

import { Database } from "./database/Database.ts";
import { refuse } from "./Ledger.ts";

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
