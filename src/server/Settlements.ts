/**
 * What the payment providers have sent to the bank of the operator, as they tell of it. The page of a payment says with it
 * where its money has gone, and what arrives at the bank is known to be from a provider and from no customer.
 */
import {
  and,
  between,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNull,
  not,
  notExists,
  notInArray,
  type SQL,
  sql,
} from "drizzle-orm";
import { aliasedTable } from "drizzle-orm/alias";
import { Array, Effect, Option, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { addDays, type CalendarDate, max, min } from "#domain/CalendarDate";
import type { SettlementId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import { inDecimals } from "#domain/Money";

import * as Recognising from "./bank/Recognising.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import type { Settlement } from "./modules/Gateway.ts";
import { first, inquiry, known as there, Office, operation } from "./Operation.ts";
import * as Payments from "./Payments.ts";

const { bankAccounts, bankEntries, settledPayments, settlements, transactions } = tables;

/** How a provider tells of them, if it does. One whose settings do not work tells nothing. */
const abilityOf = (gateway: GatewayName) =>
  Modules.gateway(gateway).pipe(
    Effect.map(({ settlements: ability }) => Option.fromUndefinedOr(ability)),
    Effect.catchTag("ModuleError", () => Effect.succeedNone),
  );

/** The providers in use that tell what they send. */
export const tellers = Effect.flatMap(
  Payments.available,
  Effect.filter((gateway) => Effect.map(abilityOf(gateway), Option.isSome)),
).pipe(Effect.withSpan("Settlements.tellers"));

/** So many days back a provider is asked at most, and at least, as it can take some days until all of it is told. */
const reach = { most: 90, least: 14 } as const;

/** From which day on something may be new. */
const since = Effect.fnUntraced(function* (gateway: GatewayName) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const latest = yield* read.query.settlements.findFirst({
    where: { gateway },
    columns: { day: true },
    orderBy: { day: "desc" },
  });
  const earliest = addDays(today, -reach.most);
  return latest === undefined ? earliest : max(earliest, min(latest.day, addDays(today, -reach.least)));
});

/** Between these days, counted from the one on which a provider expects its money at the bank, the bank books it. */
const arrives = { from: -3, until: 7 } as const;

/**
 * Knows the money of providers among what came to the accounts whose money is matched by itself: the amount, the day and
 * what a provider has the bank write all say the same, and nothing else does. Only what is new is looked at, so that what
 * staff have reopened stays with them. Answers what it was.
 */
export const recognise = Effect.fn("Settlements.recognise")(function* (isNew: SQL | undefined) {
  const writer = yield* Writer;
  const arrived = aliasedTable(bankEntries, "arrived");
  const found = yield* writer
    .select({
      entryId: bankEntries.id,
      settlementId: settlements.id,
      statement: settlements.statement,
      written: sql<string>`${bankEntries.party} || ' ' || ${bankEntries.text}`,
      isNew: sql<boolean>`${isNew ?? sql`false`}`,
    })
    .from(bankEntries)
    .innerJoin(bankAccounts, and(eq(bankAccounts.id, bankEntries.accountId), eq(bankAccounts.isAutomatic, true)))
    .innerJoin(
      settlements,
      and(
        eq(settlements.currency, bankAccounts.currency),
        eq(settlements.amount, bankEntries.amount),
        between(
          bankEntries.bookedOn,
          sql`${settlements.day} + ${arrives.from}::int`,
          sql`${settlements.day} + ${arrives.until}::int`,
        ),
      ),
    )
    .where(
      and(
        isNull(bankEntries.transactionId),
        isNull(bankEntries.settlementId),
        eq(bankEntries.isIgnored, false),
        notExists(
          writer
            .select({ one: sql`1` })
            .from(arrived)
            .where(eq(arrived.settlementId, settlements.id)),
        ),
      ),
    );
  const meant = Array.filter(found, ({ statement, written }) => Recognising.names(written, statement));
  const evident = Array.filter(
    meant,
    ({ entryId, isNew: counts, settlementId }) =>
      counts &&
      Array.filter(meant, (other) => other.entryId === entryId || other.settlementId === settlementId).length === 1,
  );
  yield* Effect.forEach(
    evident,
    ({ entryId, settlementId }) => writer.update(bankEntries).set({ settlementId }).where(eq(bankEntries.id, entryId)),
    { discard: true },
  );
  return Array.map(evident, Struct.get("entryId"));
});

/** Keeps what a provider told of a time, and which payments of customers are in it. */
const keep = Effect.fnUntraced(function* (gateway: GatewayName, day: CalendarDate, told: ReadonlyArray<Settlement>) {
  const writer = yield* Writer;
  const currencies = yield* Currencies.list;
  const kept = Array.getSomes(
    Array.map(told, ({ amount, ...settlement }) =>
      Option.flatMap(
        Array.findFirst(currencies, ({ code }) => code === amount.currency.code),
        ({ code: currency, decimals }) =>
          Option.map(inDecimals(amount, decimals), (fitting) => ({ ...settlement, amount: fitting, currency })),
      ),
    ),
  );
  // What the bank gave back to the provider is not told any more, and has not arrived.
  yield* writer.delete(settlements).where(
    and(
      eq(settlements.gateway, gateway),
      gte(settlements.day, day),
      notInArray(settlements.reference, Array.map(kept, Struct.get("reference"))),
      not(
        exists(
          writer
            .select({ one: sql`1` })
            .from(bankEntries)
            .where(eq(bankEntries.settlementId, settlements.id)),
        ),
      ),
    ),
  );
  const known = yield* writer.query.settlements.findMany({
    where: { gateway, reference: { in: Array.map(kept, Struct.get("reference")) } },
  });
  const isKnown = ({ amount, day: on, reference }: (typeof kept)[number]) =>
    Array.some(known, (one) => one.reference === reference && one.amount === amount && one.day === on);
  const changed = yield* Effect.forEach(
    kept,
    Effect.fnUntraced(function* (settlement) {
      const { payments, reference, ...values } = settlement;
      const { id } = yield* there(
        first(
          writer
            .insert(settlements)
            .values({ gateway, reference, ...values })
            .onConflictDoUpdate({ target: [settlements.gateway, settlements.reference], set: values })
            .returning({ id: settlements.id }),
        ),
      );
      const ours = writer
        .select({ transactionId: transactions.id, settlementId: sql<SettlementId>`${id}::uuid`.as("settlement_id") })
        .from(transactions)
        .where(
          and(
            eq(transactions.gateway, gateway),
            inArray(transactions.reference, [...payments]),
            gt(transactions.amount, Amount.zero),
            isNull(transactions.restoreOf),
          ),
        );
      yield* writer
        .insert(settledPayments)
        .select(ours)
        .onConflictDoUpdate({ target: settledPayments.transactionId, set: { settlementId: id } });
      return isKnown(settlement) ? [] : [id];
    }),
  );
  yield* recognise(inArray(settlements.id, Array.flatten(changed)));
});

/** Asks a provider what it has sent lately, and keeps it. */
export const follow = Effect.fn("Settlements.follow")(function* (gateway: GatewayName) {
  const ability = yield* abilityOf(gateway);
  if (Option.isNone(ability)) return;
  const day = yield* inquiry(since(gateway));
  const told = yield* ability.value(day).pipe(Modules.logged(gateway, "settlements", day, Modules.nothing));
  yield* operation(keep(gateway, day, told));
});
