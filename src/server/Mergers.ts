/**
 * Accounts that have taken in another one, as long as both can still be told apart. What belongs to which is asked of the
 * database, as it follows from what each record names. Until a merger is final, wsctl by itself bills the two apart and
 * pays for the one with nothing of the other, so that what staff may want to split does not grow together.
 */
import { eq, sql } from "drizzle-orm";
import { Array, Effect, Option, Schema } from "effect";

import * as Amount from "#domain/Amount";
import type { CustomerId, MergerId, PayMethodId } from "#domain/Ids";
import { Related } from "#domain/Matter";

import { Database } from "./database/Database.ts";
import { creditEntries } from "./database/schema/index.ts";
import * as Ledger from "./Ledger.ts";
import { Account } from "./Operation.ts";

/** What has become part of an account and can still be split off, if there is something. */
export const openOf = Effect.fnUntraced(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  return yield* read.query.mergers.findFirst({ where: { customerId } });
});

/** The IDs of the records of an account that were its own, that came to it with another one, or that go with either. */
const sidesOf = Effect.fnUntraced(function* (customerId: CustomerId) {
  const merger = yield* openOf(customerId);
  if (merger === undefined) return undefined;
  const { read } = yield* Database;
  const found = yield* read
    .select({ id: sql<string>`id`, side: sql<"moved" | "own">`sides[1]` })
    .from(sql`merged_sides(${merger.id})`)
    .where(sql`cardinality(sides) = 1 and id is not null`);
  const of = (side: "moved" | "own") => new Set(Array.flatMap(found, (each) => (each.side === side ? [each.id] : [])));
  return { own: of("own"), moved: of("moved") };
});

/** Tells of the ID of a record whether that came to the account with another one, or goes with what did. */
export const movedInto = Effect.fnUntraced(function* (customerId: CustomerId) {
  const sides = yield* sidesOf(customerId);
  return (id: string) => sides?.moved.has(id) === true;
});

/**
 * Tells of a payment method whether something of the account is paid with it without anybody asking for that. One that
 * was left with one of two accounts pays for nothing of the other, as long as they can be split, and one that was left
 * with both of them pays for both.
 */
export const payingFor = Effect.fnUntraced(function* (customerId: CustomerId) {
  const sides = yield* sidesOf(customerId);
  return (method: PayMethodId, about: string | null) =>
    sides === undefined || !(about !== null && sides.moved.has(about) ? sides.own : sides.moved).has(method);
});

/** Tells of the ID of a record whether it is new since the account has taken in another one, and goes with nothing of either. */
export const sharedBy = Effect.fnUntraced(function* (customerId: CustomerId) {
  const sides = yield* sidesOf(customerId);
  return (id: string) => sides !== undefined && !sides.own.has(id) && !sides.moved.has(id);
});

/** The credit that is there for an invoice by itself: that of the account, or of the part of it that the invoice belongs to. */
export const creditBeside = Effect.fn("Mergers.creditBeside")(function* (invoice: Pick<Ledger.Invoice, "id">) {
  const { customer } = yield* Account;
  const credit = yield* Ledger.creditNow;
  const merger = yield* openOf(customer.id);
  if (merger === undefined) return credit;
  const { read } = yield* Database;
  const sides = read
    .$with("sides", { id: sql<string>`id`.as("id"), isMoved: sql<boolean>`is_moved`.as("is_moved") })
    .as(sql`select id, sides = '{moved}' as is_moved from merged_sides(${merger.id}) where id is not null`);
  const [found] = yield* read
    .with(sides)
    .select({ credit: sql<Amount.Amount>`coalesce(sum(${creditEntries.amount}), 0)`.mapWith(creditEntries.amount) })
    .from(creditEntries)
    .innerJoin(sides, eq(sides.id, creditEntries.id))
    .where(sql`${sides.isMoved} = (select is_moved from sides where id = ${invoice.id})`);
  return found === undefined ? credit : Amount.max(Amount.zero, Amount.min(credit, found.credit));
});

/** Why two accounts cannot be split any more, if that is so, with the record that is in the way if it has a page. */
export const hindranceOf = Effect.fnUntraced(function* (id: MergerId) {
  const { read } = yield* Database;
  const [found] = yield* read
    .select({ about: sql<unknown>`case when kind is not null then jsonb_build_object('_tag', kind, 'id', id) end` })
    .from(sql`split_hindrance(${id})`);
  return found === undefined
    ? Option.none()
    : Option.some({ about: yield* Effect.orDie(Schema.decodeUnknownEffect(Schema.NullOr(Related))(found.about)) });
});
