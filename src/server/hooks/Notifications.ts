/** Who is told of which event: the hooks of the operator, and the administrators by mail. */
import { count, gte, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Order, pipe, Struct } from "effect";

import { noticeNeeds } from "#domain/Access";
import { EventName, needsOfEvent } from "#domain/Hooks";
import type { AdminId } from "#domain/Ids";
import {
  countedDays,
  type NotificationChanges,
  type Notifications,
  type NotifiedColleague,
  Turn,
} from "#domain/Notifications";
import { covers, grants } from "#domain/Permission";
import { type NoticeWays, StaffNotice } from "#domain/Vocabulary";

import { Database } from "../database/Database.ts";
import { activities } from "../database/schema/index.ts";
import { Office } from "../Operation.ts";
import * as Staff from "../Staff.ts";
import * as Hooks from "./Hooks.ts";

/** How often the events have happened lately that whoever asks may see. */
const counts = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const { permissions } = yield* Staff.self;
  const tag = sql<string>`${activities.activity} ->> '_tag'`;
  const found = yield* read
    .select({ tag, count: count() })
    .from(activities)
    .where(gte(activities.createdAt, DateTime.subtract(now, { days: countedDays })))
    .groupBy(tag);
  return Array.flatMap(found, (one) =>
    pipe(
      Array.findFirst(EventName.literals, (event) => event === one.tag && grants(permissions, needsOfEvent[event])),
      Option.match({ onNone: () => [], onSome: (event) => [{ event, count: one.count }] }),
    ),
  );
});

/** Whoever asks comes first, and the others only for those who may see who works here. */
const colleagues = Effect.gen(function* () {
  const { read } = yield* Database;
  const { id: own, permissions } = yield* Staff.self;
  const found = yield* read.query.admins.findMany({
    columns: { id: true, name: true, notices: true },
    where: { disabled: false, ...(grants(permissions, "admins") ? {} : { id: own }) },
    with: { role: { columns: { permissions: true } } },
    orderBy: { name: "asc", id: "asc" },
  });
  const isOwn = ({ id }: { readonly id: AdminId }) => id === own;
  return Array.map(
    Array.sort(
      found,
      Order.mapInput(Order.Boolean, (one: (typeof found)[number]) => !isOwn(one)),
    ),
    ({ role, ...admin }): NotifiedColleague => ({
      ...admin,
      seen: Array.filter(StaffNotice.literals, (notice) => grants(role.permissions, noticeNeeds[notice])),
      mayChange: isOwn(admin) || (grants(permissions, "admins.change") && covers(permissions, role.permissions)),
    }),
  );
});

export const view = Effect.gen(function* () {
  return { counts: yield* counts, colleagues: yield* colleagues } satisfies Notifications;
}).pipe(Effect.withSpan("Notifications.view"));

/** Each of them once, and in the same order each time, so that two who change them at once do not wait for each other. */
const inOrder = <Id extends string>(turns: ReadonlyArray<{ readonly id: Id }>) =>
  Array.sort(Array.dedupe(Array.map(turns, ({ id }) => id)), Order.String);

const chosen = (notices: NoticeWays, { notice, way }: Extract<Turn, { readonly _tag: "Colleague" }>): NoticeWays =>
  way === null ? Struct.omit(notices, [notice]) : { ...notices, [notice]: way };

const isOf =
  (id: string) =>
  (turn: Turn): boolean =>
    turn.id === id;

/** Changes who is told of what. It is done as a whole, or not at all. */
export const change = Effect.fn("Notifications.change")(function* ({ turns }: NotificationChanges) {
  const ofHooks = Array.filter(turns, Turn.guards.Hook);
  const ofColleagues = Array.filter(turns, Turn.guards.Colleague);
  yield* Effect.forEach(inOrder(ofHooks), (id) => Hooks.turn(id, Array.filter(ofHooks, isOf(id))), { discard: true });
  yield* Effect.forEach(
    inOrder(ofColleagues),
    (id) => Staff.chooseNotices(id, (notices) => Array.reduce(Array.filter(ofColleagues, isOf(id)), notices, chosen)),
    { discard: true },
  );
});
