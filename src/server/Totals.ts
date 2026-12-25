/** What an account comes to: its invoices by standing, its money, and how many of its records are still going. */
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Schema, Stream } from "effect";

import { type CustomerTotals, InvoiceStanding } from "#domain/Accounts";
import * as Amount from "#domain/Amount";
import { LiveDomainStatus, LiveServiceStatus, QuoteStage } from "#domain/Vocabulary";

import { dayIn } from "./Books.ts";
import { Database } from "./database/Database.ts";
import {
  customers,
  disputes,
  domains,
  invoices,
  quotes,
  services,
  tickets,
  ticketStatuses,
  transactions,
} from "./database/schema/index.ts";
import { Account, accountMoney, Office } from "./Operation.ts";
import * as Sight from "./Sight.ts";
import { permitted } from "./Staff.ts";

/** Quotes that are not decided yet. */
const undecided = QuoteStage.pick(["draft", "delivered", "on_hold"]).literals;

const Going = Schema.Struct({ going: Schema.Int, all: Schema.Int });

const Found = Schema.Struct({
  totals: Schema.Struct({
    money: Schema.optionalKey(
      Schema.Struct({
        invoices: Schema.Array(Schema.Struct({ standing: InvoiceStanding, count: Schema.Int, sum: Amount.Amount })),
        received: Amount.Amount,
        refunded: Amount.Amount,
        fees: Amount.Amount,
        quotes: Going,
      }),
    ),
    services: Schema.optionalKey(Going),
    domains: Schema.optionalKey(Going),
    tickets: Schema.optionalKey(Going),
    months: Schema.Int,
  }),
});

const decodeFound = Schema.decodeUnknownEffect(Found);

/** The sums in the currency of the account, with every standing, also where there is no invoice. */
const moneyOf = Effect.fnUntraced(function* (sums: NonNullable<(typeof Found.Type)["totals"]["money"]>) {
  const tally = Array.map(InvoiceStanding.literals, (standing) =>
    Array.findFirst(sums.invoices, (each) => each.standing === standing).pipe(
      Option.getOrElse(() => ({ standing, count: 0, sum: Amount.zero })),
    ),
  );
  return {
    quotes: sums.quotes,
    invoices: yield* Effect.forEach(tally, ({ sum, ...each }) =>
      Effect.map(accountMoney(sum), (money) => ({ ...each, sum: money })),
    ),
    received: yield* accountMoney(sums.received),
    refunded: yield* accountMoney(sums.refunded),
    fees: yield* accountMoney(sums.fees),
    net: yield* accountMoney(Amount.subtract(Amount.subtract(sums.received, sums.refunded), sums.fees)),
  };
});

/** What the account comes to, as far as whoever acts may see it. */
export const ofCustomer = Effect.gen(function* () {
  const { stream } = yield* Database;
  const may = yield* permitted;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const { id } = customer;
  const zone = DateTime.zoneToString(settings.timeZone);
  const going = (table: typeof services | typeof domains | typeof quotes, condition: SQL) =>
    sql`(select jsonb_build_object('going', count(*) filter (where ${condition}), 'all', count(*))
      from ${table} where ${table.customerId} = ${id})`;
  // Money that stays: a struck payment and its strike are left out together, and so is what undoes a strike.
  const kept = (aggregate: SQL) =>
    sql`(select coalesce(${aggregate}, 0) from ${transactions}
      where ${transactions.customerId} = ${id} and num_nonnulls(${transactions.strikeOf}, ${transactions.restoreOf}) = 0
        and not ${transactions.isStruck})`;
  // What a payment provider kept of a payment that a dispute took back stays a cost, with what it kept for the dispute.
  const fees = sql`(select coalesce(sum(${transactions.fee}), 0) from ${transactions}
    where ${transactions.customerId} = ${id} and (${transactions.strikeOf} is null and not ${transactions.isStruck}
      or exists (select from ${disputes} where ${disputes.strikeId} is not null
        and ${disputes.transactionId} in (${transactions.id}, ${transactions.strikeOf}))))`;
  const age = sql`age(${today}::date, ${dayIn(customers.createdAt, zone)})`;
  const money = sql`jsonb_build_object('money', jsonb_build_object(
    'invoices', coalesce((
      select jsonb_agg(jsonb_build_object('standing', standing, 'count', count, 'sum', sum))
      from (
        select case when ${invoices.status} <> 'unpaid' then ${invoices.status}::text
            when ${invoices.dueOn} < ${today} then 'overdue' else 'open' end as standing,
          count(*) as count, sum(${invoices.total}) as sum
        from ${invoices} where ${invoices.customerId} = ${id} group by 1
      ) as standings
    ), '[]'::jsonb),
    'received', ${kept(sql`sum(${transactions.amount}) filter (where ${transactions.amount} > 0)`)},
    'refunded', ${kept(sql`-sum(${transactions.amount}) filter (where ${transactions.amount} < 0)`)},
    'fees', ${fees},
    'quotes', ${going(quotes, inArray(quotes.stage, undecided))}
  ))`;
  const holdings = sql`jsonb_build_object(
    'services', ${going(services, inArray(services.status, LiveServiceStatus.literals))},
    'domains', ${going(domains, inArray(domains.status, LiveDomainStatus.literals))}
  )`;
  const asked = (isSeen: SQL | undefined) => sql`jsonb_build_object('tickets', (
    select jsonb_build_object('going', count(*) filter (where ${ticketStatuses.meaning} <> 'done'), 'all', count(*))
    from ${tickets} join ${ticketStatuses} on ${ticketStatuses.id} = ${tickets.status}
    where ${and(eq(tickets.customerId, id), isSeen)}
  ))`;
  const parts = [
    sql`jsonb_build_object('months', (extract(year from ${age}) * 12 + extract(month from ${age}))::int)`,
    ...(may("billing") ? [money] : []),
    ...(may("services") ? [holdings] : []),
    ...(may("support") ? [asked(yield* Sight.ticketsSeen)] : []),
  ];
  const [found] = yield* Stream.runCollect(
    stream(sql`select ${sql.join(parts, sql` || `)} as totals from ${customers} where ${customers.id} = ${id}`),
  );
  const { totals } = yield* Effect.orDie(decodeFound(found));
  const { money: sums, ...others } = totals;
  return { ...others, ...(sums === undefined ? {} : { money: yield* moneyOf(sums) }) } satisfies CustomerTotals;
}).pipe(Effect.withSpan("Totals.ofCustomer"));
