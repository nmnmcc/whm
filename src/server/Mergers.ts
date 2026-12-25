/**
 * Accounts that have taken in another one, as long as both can still be told apart. What belongs to which is asked of the
 * database, as it follows from what each record names. Until a merger is final, wsctl by itself bills the two apart and
 * pays for the one with nothing of the other, so that what staff may want to split does not grow together.
 */
import { eq, sql } from "drizzle-orm";
import { Array, Effect, Option, Order, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CustomerId, MergerId } from "#domain/Ids";
import { Related } from "#domain/Matter";
import { NewsChoice } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import { creditEntries, mergers } from "./database/schema/index.ts";
import * as Ledger from "./Ledger.ts";
import { Account } from "./Operation.ts";

/** What has become part of an account and can still be split off, if there is something. */
export const openOf = Effect.fnUntraced(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  return yield* read.query.mergers.findFirst({ where: { customerId } });
});

const byFewness = Order.mapInput(Order.Number, (choice: NewsChoice) => NewsChoice.literals.indexOf(choice));

/** Of two choices the one of fewer mails with news. */
export const fewest = Order.max(byFewness);

/**
 * Keeps in mind how many mails with news somebody wants as long as two accounts are one. Whoever ends them wants none from
 * either, also once the two are split again.
 */
export const limitNews = Effect.fnUntraced(function* (choice: NewsChoice) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const merger = yield* openOf(customer.id);
  if (merger === undefined) return;
  const news = merger.news === null ? choice : fewest(merger.news, choice);
  yield* writer.update(mergers).set({ news }).where(eq(mergers.id, merger.id));
});

/** The account that somebody means by a number, as the one that had it may have become part of another one since. */
export const remainingOf = Effect.fnUntraced(function* (id: CustomerId) {
  const { read } = yield* Database;
  const former = yield* read.query.formerAccounts.findFirst({ where: { id } });
  return former?.customerId ?? id;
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
