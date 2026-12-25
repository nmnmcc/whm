/** What customers read of what happened to something that they have. */
import { sql } from "drizzle-orm";
import { Array, Effect, Schema } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import type { Activity } from "#domain/Activity";
import {
  HistoryEntry,
  HistoryKind,
  type HistoryOfOwn,
  MemberDeed,
  type MemberDeeds,
  needsOfHistory,
} from "#domain/History";
import { type ContactId, OrderId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";

import { contactOf } from "./Contacts.ts";
import { Database } from "./database/Database.ts";
import { after, naming } from "./database/Search.ts";
import { Account } from "./Operation.ts";
import * as Reach from "./Reach.ts";

const isTold = Schema.is(HistoryEntry.fields.activity);

/** Whether somebody in an account is told of something that happened there. */
export const isToldTo =
  (session: CustomerSession) =>
  (activity: Activity): activity is HistoryEntry["activity"] =>
    isTold(activity) && mayAccess(session, needsOfHistory[activity._tag]);

/** Whether something happens to the account itself, and to none of its records. */
const isOfAccount = (kind: HistoryKind) => needsOfHistory[kind] === "profile";

/** What happened to a record of the account or to the account itself, the latest first, as far as whoever asks may see it. */
export const of = Effect.fn("History.of")(function* (
  session: CustomerSession,
  { about, before, kind: only }: HistoryOfOwn,
) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const kinds = Array.filter(
    only === undefined ? HistoryKind.literals : [only],
    (kind) => isOfAccount(kind) === (about === undefined) && mayAccess(session, needsOfHistory[kind]),
  );
  // Whoever gets to one website only hears of nothing else.
  if (about !== undefined && !(yield* Reach.holdsEither(customer.id, about))) return pageOf<HistoryEntry>([]);
  // The invoice of an order is part of what happens to it.
  const order =
    about === undefined
      ? undefined
      : yield* read.query.orders.findFirst({
          where: { id: OrderId.make(about), customerId: customer.id },
          columns: { invoiceId: true },
        });
  const records = [...Array.fromNullishOr(about), ...Array.fromNullishOr(order?.invoiceId)];
  const found = yield* read.query.activities.findMany({
    where: {
      id: after(before),
      customerId: customer.id,
      RAW: ({ activity, names }) =>
        sql`${about === undefined ? sql`true` : naming(names, records)} and ${activity} ->> '_tag' = any(${sql.param([...kinds])}::text[])`,
    },
    columns: { id: true, actor: true, activity: true, createdAt: true },
    with: { user: { columns: { name: true } } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.flatMap(found, ({ activity, actor: kind, createdAt, id, user }): ReadonlyArray<HistoryEntry> =>
      isTold(activity) ? [{ id, by: { kind, name: user?.name ?? null }, activity, createdAt }] : [],
    ),
  );
});

const isDeed = Schema.is(MemberDeed.fields.activity);

/** What somebody has done who was let in to the account, the latest first, as far as whoever asks may see it. */
export const deedsOf = Effect.fn("History.deedsOf")(function* (
  session: CustomerSession,
  id: ContactId,
  { before }: MemberDeeds,
) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { userId } = yield* contactOf(id);
  if (userId === null) return pageOf<MemberDeed>([]);
  const kinds = [
    "AccountJoined",
    ...Array.filter(HistoryKind.literals, (kind) => mayAccess(session, needsOfHistory[kind])),
  ];
  const found = yield* read.query.activities.findMany({
    where: {
      id: after(before),
      customerId: customer.id,
      actorId: userId,
      RAW: ({ activity }) => sql`${activity} ->> '_tag' = any(${sql.param(kinds)}::text[])`,
    },
    columns: { id: true, activity: true, createdAt: true },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.flatMap(found, ({ activity, ...entry }): ReadonlyArray<MemberDeed> =>
      isDeed(activity) ? [{ ...entry, activity }] : [],
    ),
  );
});
