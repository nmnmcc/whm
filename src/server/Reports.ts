/** Reports about the business as tables and as files, and the numbers that the staff see first. */
import { and, between, eq, lt, lte, or, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, DateTime, Effect, Match, Option, Record, Schema, Stream, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { convert, type Quoted } from "#domain/Money";
import {
  Cell,
  type CellKind,
  type ColumnName,
  type Earned,
  type Income,
  mostRows,
  type Overview,
  type ReportName,
  reports,
  type ReportView,
  tallies,
  type Tally,
  type TalliedReport,
  totals,
} from "#domain/Reports";
import { companyCountry } from "#domain/Settings";
import { type SpanFilter, spanOf } from "#domain/Spans";

import { encode } from "./Csv.ts";
import * as Currencies from "./Currencies.ts";
import * as DailyHistory from "./DailyHistory.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { Office } from "./Operation.ts";
import { queries, type Question } from "./ReportQueries.ts";
import { permitted } from "./Staff.ts";
import * as Taxes from "./Taxes.ts";
import { type Reads, wordingFor } from "./Wording.ts";

/** Reports that say what customers pay again and again. */
const ofRecurring: ReadonlyArray<ReportName> = [
  "recurring",
  "recurring_changes",
  "recurring_planned",
  "forecast",
  "leaving",
  "servers",
  "server_products",
];

/** What a report is asked: its days, and what they mean here. */
export const questionOf = Effect.fnUntraced(function* (name: ReportName, filter: SpanFilter) {
  const { settings, today } = yield* Office;
  return {
    ...spanOf(filter, today, reports[name].span ?? undefined),
    today,
    zone: DateTime.zoneToString(settings.timeZone),
    language: settings.language,
    areDomainsTaxed: settings.taxDomains,
    relieved: Array.contains(ofRecurring, name) ? yield* Taxes.relieved : Taxes.nobody,
  } satisfies Question;
});

const Row = Schema.Struct({ cells: Schema.Array(Schema.Json) });
const decodeRow = Schema.decodeUnknownEffect(Row);
const decodeCells = Schema.decodeUnknownEffect(Schema.toCodecJson(Schema.Array(Cell)));

/**
 * Rows one after the other, each with its cells in the order of the columns.
 * `kinds` has the names of the columns and what is in them, `values` how the
 * database computes each by its name, and `from` where the rows come from.
 */
export const tableOf = Effect.fnUntraced(function* (
  kinds: ReadonlyArray<readonly [string, CellKind]>,
  values: Readonly<Record<string, SQLWrapper>>,
  from: SQL,
  given?: SQL,
) {
  const { stream } = yield* Database;
  const selected = Array.getSomes(Array.map(kinds, ([column]) => Record.get(values, column)));
  const prefix = given === undefined ? sql`` : sql`with ${given} `;
  return stream(sql`${prefix}select jsonb_build_array(${sql.join(selected, sql`, `)}) as cells ${from}`).pipe(
    Stream.mapEffect((row) =>
      decodeRow(row).pipe(
        Effect.flatMap(({ cells }) =>
          decodeCells(
            Array.zipWith(cells, kinds, (value, [, _tag]) => (value === null ? { _tag: "Nothing" } : { _tag, value })),
          ),
        ),
        Effect.orDie,
      ),
    ),
  );
});

const rowsOf = (name: ReportName, question: Question) => {
  const { columns, from, given } = queries[name](question);
  const kinds: Readonly<Record<string, CellKind>> = reports[name].columns;
  return tableOf(Record.toEntries(kinds), columns, from, given);
};

/** A report with as many rows as a page can show. */
export const view = Effect.fn("Reports.view")(function* (name: ReportName, filter: SpanFilter) {
  const question = yield* questionOf(name, filter);
  const rows = yield* Stream.runCollect(Stream.take(yield* rowsOf(name, question), mostRows + 1));
  return {
    name,
    period: reports[name].span === null ? null : Struct.pick(question, ["from", "until"]),
    rows: Array.take(rows, mostRows),
    isComplete: rows.length <= mostRows,
  } satisfies ReportView;
});

/** A report as a file for the spreadsheet of its reader, with all rows. Staff write numbers like the country they work in. */
export const file = Effect.fn("Reports.file")(function* (
  name: ReportName,
  filter: SpanFilter,
  { language, timeZone }: Omit<Reads, "region">,
) {
  const { settings } = yield* Office;
  const question = yield* questionOf(name, filter);
  const wording = wordingFor({ language, timeZone, region: companyCountry(settings) }, settings);
  const titles = Array.map(Struct.keys(reports[name].columns), (column) => wording.messages.report.column[column]);
  return {
    name: `${name}-${question.until}.csv`,
    type: "text/csv; charset=utf-8",
    content: encode(titles, yield* rowsOf(name, question), wording, yield* Modules.named),
  };
});

/** What the rows of a report are taken together by, and of which kind the number is that comes out. */
const counted = (tally: Tally, valueOf: (column: ColumnName) => SQL, kindOf: (column: ColumnName) => CellKind) =>
  Match.value(tally).pipe(
    Match.withReturnType<{
      readonly value: SQL;
      readonly number: SQL;
      readonly kind: CellKind;
      readonly each?: SQL;
    }>(),
    Match.discriminatorsExhaustive("by")({
      rows: () => ({ value: sql`1`, number: sql`count(*)`, kind: "Count" }),
      // Whoever has not answered has given no kind of answer.
      kinds: ({ of }) => ({
        value: valueOf(of),
        number: sql`count(distinct value) filter (where to_jsonb(value) ->> '_tag' is distinct from 'None')`,
        kind: "Count",
      }),
      sum: ({ of }) => ({
        value: sql.join(Array.map(of, valueOf), sql` + `),
        number: sql`coalesce(sum(value), 0)`,
        kind: kindOf(of[0]),
      }),
      most: ({ of }) => ({ value: valueOf(of), number: sql`max(value)`, kind: kindOf(of) }),
      mean: ({ each, of }) => ({
        value: valueOf(of),
        each: valueOf(each),
        number: sql`round(sum(value * each) / nullif(sum(each) filter (where value is not null), 0), 1)`,
        kind: kindOf(of),
      }),
    }),
  );

/**
 * What the rows of a report come to by a tally, computed by the database: one number, or if it is money, one for each
 * currency, and none at all for those of which nobody knows how much they are.
 */
const tallied = Effect.fnUntraced(function* (name: ReportName, tally: Tally, filter: SpanFilter) {
  const { columns, from, given } = queries[name](yield* questionOf(name, filter));
  const values: Readonly<Record<string, SQLWrapper>> = columns;
  const kinds: Readonly<Record<string, CellKind>> = reports[name].columns;
  const {
    each = sql`1`,
    kind,
    number,
    value,
  } = counted(
    tally,
    (column) => sql`${values[column]}`,
    (column) => kinds[column] ?? "Count",
  );
  const rows = sql`from (select ${value} as value, ${each} as each ${from}) as counted`;
  const found = (figure: SQL, all: SQL) =>
    Effect.map(Effect.flatMap(tableOf([["figure", kind]], { figure }, all, given), Stream.runCollect), Array.flatten);
  if (kind !== "Money") return { isMoney: false, cells: yield* found(number, rows) };
  const currency = sql`value -> 'currency'`;
  const amount = sql`(value ->> 'amount')::bigint`;
  const inCurrency = sql`case when ${currency} is not null then jsonb_build_object(
    'currency', ${currency}, 'amount', ${tally.by === "most" ? sql`max(${amount})` : sql`sum(${amount})`}
  ) end`;
  return { isMoney: true, cells: yield* found(inCurrency, sql`${rows} group by ${currency}`) };
});

/** One number for all that a report has. */
const figureOf = Effect.fnUntraced(function* (name: TalliedReport) {
  const tally: Tally = tallies[name];
  const { cells, isMoney } = yield* tallied(name, tally, {});
  if (!isMoney) return Option.getOrElse(Array.head(cells), (): Cell => ({ _tag: "Nothing" }));
  const amounts = Array.filter(cells, Cell.guards.Money);
  // There are rows, and none of them says how much: the costs of no server are known.
  if (amounts.length === 0 && cells.length > 0) return { _tag: "Nothing" } satisfies Cell;
  const own = yield* Currencies.standard;
  const all = yield* Currencies.list;
  const converted = Array.map(amounts, ({ value: { amount: found, currency: its } }) =>
    Option.match(
      Array.findFirst(all, ({ code }) => code === its.code),
      { onNone: () => found, onSome: (quoted) => convert(found, quoted, own) },
    ),
  );
  return {
    _tag: "Money",
    value: {
      amount: tally.by === "most" ? Amount.Amount.make(Math.max(0, ...converted)) : Amount.sumAll(converted),
      currency: Struct.pick(own, ["code", "decimals"]),
    },
  } satisfies Cell;
});

/** What each of some reports comes to in the time that it is about unless somebody asks for another. */
export const figures = Effect.fn("Reports.figures")(function* (names: ReadonlyArray<TalliedReport>) {
  return yield* Effect.forEach(names, (name) => Effect.map(figureOf(name), (value) => ({ name, value })), {
    concurrency: 3,
  });
});

const nothing = Effect.succeed({});

/**
 * What the columns of a report add up to that say the most, in every currency that it has. A report that nothing can
 * be added up of says how many rows it has.
 */
export const totalsOf = Effect.fn("Reports.totalsOf")(function* (name: ReportName, filter: SpanFilter) {
  if (!Array.isReadonlyArrayNonEmpty(totals[name])) {
    const { cells } = yield* tallied(name, { by: "rows" }, filter);
    return [{ column: null, cells }];
  }
  const none = Effect.map(Currencies.standard, (own) => [
    Cell.make({ _tag: "Money", value: { amount: Amount.zero, currency: Struct.pick(own, ["code", "decimals"]) } }),
  ]);
  return yield* Effect.forEach(
    totals[name],
    Effect.fnUntraced(function* (column) {
      const { cells, isMoney } = yield* tallied(name, { by: "sum", of: [column] }, filter);
      return { column, cells: isMoney && cells.length === 0 ? yield* none : cells };
    }),
  );
});

/** What waits for the staff, and how much there is, as far as whoever asks may see it. */
export const overview = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const may = yield* permitted;
  const { cancelRequests, customers, domainFindings, domains, failures, invoices, orders, services } = tables;
  const [ofOrders, ofBilling, ofServices, ofCustomers, ofLogs] = yield* Effect.all(
    [
      may("orders") ? Effect.all({ pendingOrders: read.$count(orders, eq(orders.status, "pending")) }) : nothing,
      may("billing")
        ? Effect.all({
            overdueInvoices: read.$count(invoices, and(eq(invoices.status, "unpaid"), lt(invoices.dueOn, today))),
          })
        : nothing,
      may("services")
        ? Effect.all({
            cancelRequests: read.$count(cancelRequests, eq(cancelRequests.done, false)),
            pendingServices: read.$count(services, eq(services.status, "pending")),
            domainFindings: read.$count(domainFindings, eq(domainFindings.isTaken, false)),
            activeServices: read.$count(services, eq(services.status, "active")),
            activeDomains: read.$count(domains, eq(domains.status, "active")),
          })
        : nothing,
      may("customers")
        ? Effect.all({ activeCustomers: read.$count(customers, eq(customers.status, "active")) })
        : nothing,
      may("logs") ? Effect.all({ failures: read.$count(failures), daily: DailyHistory.state }) : nothing,
    ],
    { concurrency: 3 },
  );
  return { ...ofOrders, ...ofBilling, ...ofServices, ...ofCustomers, ...ofLogs } satisfies Overview;
}).pipe(Effect.withSpan("Reports.overview"));

type Sums = Readonly<Record<keyof Earned, { readonly now: Amount.Amount; readonly before: Amount.Amount }>>;

const earned = ({ code, decimals }: Quoted, { month, today, year }: Sums): Earned => {
  const inCurrency = ({ before, now }: Sums[keyof Sums]) => {
    const currency = { code, decimals };
    return { now: { amount: now, currency }, before: { amount: before, currency } };
  };
  return { today: inCurrency(today), month: inCurrency(month), year: inCurrency(year) };
};

/** The money of today, of this month and of this year, each beside what it was by the same time before. */
export const income = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now, settings, today } = yield* Office;
  const { currencies, customers, transactions } = tables;
  const { amount, createdAt, paidOn } = transactions;
  const own = yield* Currencies.standard;
  const here = DateTime.setZone(now, settings.timeZone);
  const sumOf = (isIn: SQL | undefined) => sql`coalesce(sum(${amount}) filter (where ${isIn}), 0)`.mapWith(amount);
  /** On the last day before counts what was there by this time, as today is not over either. */
  const compared = (
    then: DateTime.Zoned,
    beginningOf: (day: CalendarDate.CalendarDate) => CalendarDate.CalendarDate,
  ) => {
    const day = CalendarDate.ofInstant(then);
    return {
      now: sumOf(between(paidOn, beginningOf(today), today)),
      before: sumOf(
        and(between(paidOn, beginningOf(day), day), or(lt(paidOn, day), lte(createdAt, DateTime.toUtc(then)))),
      ),
    };
  };
  const yearBefore = DateTime.subtract(here, { years: 1 });
  const found = yield* read
    .select({
      currency: { code: currencies.code, decimals: currencies.decimals, rate: currencies.rate },
      today: compared(DateTime.subtract(here, { days: 1 }), (day) => day),
      month: compared(DateTime.subtract(here, { months: 1 }), (day) => CalendarDate.addMonths(day, 0, 1)),
      year: compared(yearBefore, CalendarDate.startOfYear),
    })
    .from(transactions)
    .innerJoin(customers, eq(customers.id, transactions.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(
      and(
        eq(transactions.isPast, false),
        between(paidOn, CalendarDate.startOfYear(CalendarDate.ofInstant(yearBefore)), today),
      ),
    )
    .groupBy(currencies.code)
    .orderBy(currencies.code);
  const totalOf = (span: keyof Earned) => {
    const summed = (time: "before" | "now") =>
      Amount.sumAll(Array.map(found, ({ currency, ...sums }) => convert(sums[span][time], currency, own)));
    return { now: summed("now"), before: summed("before") };
  };
  return {
    total: earned(own, { today: totalOf("today"), month: totalOf("month"), year: totalOf("year") }),
    isConverted: Array.some(found, ({ currency }) => currency.code !== own.code),
    currencies: Array.map(found, ({ currency, ...sums }) => earned(currency, sums)),
  } satisfies Income;
}).pipe(Effect.withSpan("Reports.income"));
