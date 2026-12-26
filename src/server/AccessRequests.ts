/** What administrators ask for whose role does not let them see a page, and who could let them. */
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect } from "effect";

import type { AnsweredRequest } from "#domain/ContactRights";
import type { AdminId } from "#domain/Ids";
import { covers, grants, lacking, type Need } from "#domain/Permission";

import { Database, Writer } from "./database/Database.ts";
import { admins } from "./database/schema/index.ts";
import { asked, audit, Office } from "./Operation.ts";
import { managed, self } from "./Staff.ts";

/** What the one who acts has asked for already. */
const requestOf = Effect.fnUntraced(function* (id: AdminId) {
  const { read } = yield* Database;
  const { request } = yield* asked(read.query.admins.findFirst({ where: { id }, columns: { request: true } }));
  return request?.needs ?? [];
});

/** How the one who acts could get to do what needs all this. Whoever lets them has it, and may change their role. */
export const own = Effect.fn("AccessRequests.own")(function* (needs: ReadonlyArray<Need>) {
  const { read } = yield* Database;
  const { id, roleId } = yield* self;
  const role = yield* asked(read.query.roles.findFirst({ where: { id: roleId } }));
  const colleagues = yield* read.query.admins.findMany({
    where: { disabled: false },
    columns: { id: true, name: true },
    with: { role: { columns: { permissions: true } } },
    orderBy: { name: "asc", id: "asc" },
  });
  return {
    role: role.name,
    granters: Array.flatMap(colleagues, ({ role: { permissions }, ...colleague }) =>
      grants(permissions, "admins.change") &&
      covers(permissions, role.permissions) &&
      Array.isReadonlyArrayEmpty(lacking(permissions, needs))
        ? [colleague]
        : [],
    ),
    asked: yield* requestOf(id),
  };
});

/** Asks for what the one who acts may not do yet, besides what they have asked for before. */
export const ask = Effect.fn("AccessRequests.ask")(function* (wanted: ReadonlyArray<Need>) {
  const writer = yield* Writer;
  const { now: askedAt } = yield* Office;
  const { id, permissions } = yield* self;
  const before = yield* requestOf(id);
  const more = Array.difference(lacking(permissions, wanted), before);
  if (Array.isReadonlyArrayEmpty(more)) return;
  yield* writer
    .update(admins)
    .set({ request: { needs: [...before, ...more], askedAt } })
    .where(eq(admins.id, id));
  yield* audit({ _tag: "AccessRequested", needs: more });
});

/** Leaves the role of a colleague as it is. If they have asked for something else since, nobody has declined that. */
export const decline = Effect.fn("AccessRequests.decline")(function* (id: AdminId, { askedAt }: AnsweredRequest) {
  const writer = yield* Writer;
  const { name, request } = yield* managed(id);
  yield* asked(
    Effect.succeed(request !== null && DateTime.Equivalence(request.askedAt, askedAt) ? request : undefined),
  );
  yield* writer.update(admins).set({ request: null }).where(eq(admins.id, id));
  yield* audit({ _tag: "AccessDeclined", name });
});
