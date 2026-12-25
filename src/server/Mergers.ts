/**
 * Accounts that have taken in another one, as long as both can still be told apart. What belongs to which is asked of the
 * database, as it follows from what each record names. Until a merger is final, wsctl by itself bills the two apart and
 * pays for the one with nothing of the other, so that what staff may want to split does not grow together.
 */
import { eq, sql } from "drizzle-orm";
import { Array, Effect, Option, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CustomerId, MergerId } from "#domain/Ids";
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

/** Tells of the ID of a record whether that came to the account with another one, or goes with what did. */
export const movedInto = Effect.fnUntraced(function* (customerId: CustomerId) {
  const merger = yield* openOf(customerId);
  if (merger === undefined) return () => false;
  const { read } = yield* Database;
  const found = yield* read
    .select({ id: sql<string>`id` })
    .from(sql`merged_sides(${merger.id})`)
    .where(sql`sides = '{moved}' and id is not null`);
  const moved = new Set(Array.map(found, Struct.get("id")));
  return (id: string) => moved.has(id);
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
