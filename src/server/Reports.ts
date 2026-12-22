/** Reports about the business as tables and as files, and the numbers that the staff see first. */
import { and, between, eq, lt, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, DateTime, Effect, Record, Schema, Stream, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { convert, type Quoted } from "#domain/Money";
import {
  Cell,
  type CellKind,
  type Income,
  mostRows,
  type Overview,
  type ReportName,
  reports,
  type ReportView,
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
import * as Taxes from "./Taxes.ts";
import { type Reads, wordingFor } from "./Wording.ts";

const questionOf = Effect.fnUntraced(function* (name: ReportName, filter: SpanFilter) {
  const { settings, today } = yield* Office;
  return {
    ...spanOf(filter, today),
    today,
    zone: DateTime.zoneToString(settings.timeZone),
    language: settings.language,
    areDomainsTaxed: settings.taxDomains,
    relieved: name === "recurring" || name === "forecast" ? yield* Taxes.relieved : Taxes.nobody,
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
    period: reports[name].isDated ? Struct.pick(question, ["from", "until"]) : null,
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

/** What waits for the staff, and how much there is. */
export const overview = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { cancelRequests, customers, domainFindings, domains, failures, invoices, orders, services } = tables;
  return yield* Effect.all(
    {
      pendingOrders: read.$count(orders, eq(orders.status, "pending")),
      overdueInvoices: read.$count(invoices, and(eq(invoices.status, "unpaid"), lt(invoices.dueOn, today))),
      cancelRequests: read.$count(cancelRequests, eq(cancelRequests.done, false)),
      pendingServices: read.$count(services, eq(services.status, "pending")),
      domainFindings: read.$count(domainFindings, eq(domainFindings.isTaken, false)),
      failures: read.$count(failures),
      activeServices: read.$count(services, eq(services.status, "active")),
      activeDomains: read.$count(domains, eq(domains.status, "active")),
      activeCustomers: read.$count(customers, eq(customers.status, "active")),
      daily: DailyHistory.state,
    } satisfies Record<keyof Overview, unknown>,
    { concurrency: 3 },
  );
}).pipe(Effect.withSpan("Reports.overview"));

const earned = ({ code, decimals }: Quoted, today: Amount.Amount, month: Amount.Amount) => {
  const currency = { code, decimals };
  return { today: { amount: today, currency }, month: { amount: month, currency } };
};

/** The money of today and of this month. */
export const income = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { currencies, customers, transactions } = tables;
  const own = yield* Currencies.standard;
  const since = (from: CalendarDate.CalendarDate) => between(transactions.paidOn, from, today);
  const thisMonth = since(CalendarDate.addMonths(today, 0, 1));
  const found = yield* read
    .select({
      currency: { code: currencies.code, decimals: currencies.decimals, rate: currencies.rate },
      today: sql`coalesce(sum(${transactions.amount}) filter (where ${since(today)}), 0)`.mapWith(transactions.amount),
      month: sql`sum(${transactions.amount})`.mapWith(transactions.amount),
    })
    .from(transactions)
    .innerJoin(customers, eq(customers.id, transactions.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(thisMonth)
    .groupBy(currencies.code)
    .orderBy(currencies.code);
  const totalOf = (key: "month" | "today") =>
    Amount.sumAll(Array.map(found, ({ currency, ...amounts }) => convert(amounts[key], currency, own)));
  return {
    total: earned(own, totalOf("today"), totalOf("month")),
    isConverted: Array.some(found, ({ currency }) => currency.code !== own.code),
    currencies: Array.map(found, (each) => earned(each.currency, each.today, each.month)),
  } satisfies Income;
}).pipe(Effect.withSpan("Reports.income"));
