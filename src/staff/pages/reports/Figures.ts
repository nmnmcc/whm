/** What the rows of a report add up to, and what is drawn of them. */
import { Array, Equal, Number, Option, Order, pipe, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { addDays, addMonths, type CalendarDate, isBefore, max, min } from "#domain/CalendarDate";
import type { Currency } from "#domain/Money";
import { Cell, type ColumnName, type ReportName, reports } from "#domain/Reports";
import { type Span, usualSpans } from "#domain/Spans";

export type Row = ReadonlyArray<Cell>;

/** Another report about the same matter, of which the first rows or the picture stand below. */
export interface Supplement {
  readonly name: ReportName;
  readonly look: "picture" | "table";
}

interface Shape {
  /** The columns whose sums say the most. */
  readonly totals: ReadonlyArray<ColumnName>;
  /** Whether the sums, and what is drawn, say all that there is to say of a single month, or of a report without months. */
  readonly isSummed?: boolean;
  /** The columns that are drawn, and by what. */
  readonly picture?: { readonly by: ColumnName; readonly values: ReadonlyArray<ColumnName> };
  /** What stands below, some of it side by side. */
  readonly more?: ReadonlyArray<ReadonlyArray<Supplement>>;
}

const listed = (name: ReportName): Supplement => ({ name, look: "table" });
const drawn = (name: ReportName): Supplement => ({ name, look: "picture" });

export const shapes: Readonly<Record<ReportName, Shape>> = {
  income: {
    totals: ["received", "refunded", "fees", "net"],
    isSummed: true,
    picture: { by: "month", values: ["net"] },
    more: [[listed("payments")], [listed("gateways")]],
  },
  gateways: { totals: ["received", "refunded", "fees", "net"], picture: { by: "gateway", values: ["net"] } },
  payments: { totals: ["received", "fees", "net"] },
  products: { totals: ["sold", "invoiced"], picture: { by: "product", values: ["invoiced"] } },
  recurring: { totals: ["monthly", "active"], picture: { by: "product", values: ["monthly"] } },
  forecast: { totals: ["expected", "renewals"], picture: { by: "month", values: ["expected"] } },
  year_on_year: {
    totals: ["net", "newCustomers", "orders"],
    picture: { by: "month", values: ["net", "netYearBefore"] },
  },
  taxes: {
    totals: ["charged", "base"],
    picture: { by: "month", values: ["charged"] },
    more: [[listed("tax_by_country")], [listed("reverse_charge")], [listed("tax_documents")]],
  },
  tax_by_country: { totals: ["charged", "base"], picture: { by: "country", values: ["charged"] } },
  reverse_charge: { totals: ["base", "invoices"], picture: { by: "country", values: ["base"] } },
  tax_documents: { totals: ["charged", "base"] },
  aging: {
    totals: ["outstanding", "invoices"],
    isSummed: true,
    picture: { by: "age", values: ["outstanding"] },
    more: [[listed("debtors")], [listed("unpaid_invoices")]],
  },
  debtors: { totals: ["outstanding"] },
  unpaid_invoices: { totals: ["outstanding"] },
  customers: {
    totals: ["newCustomers", "withService", "orders"],
    isSummed: true,
    picture: { by: "month", values: ["newCustomers", "orders"] },
    more: [[drawn("origins"), drawn("countries")]],
  },
  countries: { totals: ["customers", "withService", "services"], picture: { by: "country", values: ["customers"] } },
  origins: { totals: ["customers"], picture: { by: "origin", values: ["customers"] } },
  lifetimes: { totals: ["live", "ended"] },
  top_customers: { totals: ["net", "payments"], picture: { by: "customer", values: ["net"] } },
  credit: { totals: ["credit"], more: [[listed("credit_given")]] },
  promotions: { totals: ["ordered", "orders"], picture: { by: "code", values: ["orders"] } },
  affiliates: { totals: ["earned", "paidOut", "referrals", "visitors"] },
  leaving: { totals: ["monthly"], more: [[listed("expiring")], [drawn("churn"), drawn("causes")]] },
  expiring: { totals: [] },
  causes: { totals: ["items"], picture: { by: "cause", values: ["items"] } },
  churn: { totals: ["ended"], picture: { by: "month", values: ["ended"] } },
  domains: { totals: [] },
  domain_notices: { totals: [] },
  suspended: { totals: [] },
  credit_given: { totals: ["amount"] },
  hosted_domains: { totals: [] },
  daily: { totals: ["newOrders", "invoicesIssued", "invoicesPaid", "ticketsOpened", "cancellations"] },
  servers: { totals: ["income", "cost", "margin", "active"], picture: { by: "server", values: ["income"] } },
  usage: { totals: [] },
  support: {
    totals: ["tickets", "stillOpen"],
    more: [[drawn("reply_days"), drawn("tags")], [listed("answers"), listed("scores")], [listed("low_scores")]],
  },
  reply_days: { totals: ["tickets"], picture: { by: "weekday", values: ["firstReplyHours"] } },
  tags: { totals: ["tickets", "stillOpen"], picture: { by: "tag", values: ["tickets"] } },
  answers: { totals: ["answers"] },
  scores: { totals: ["opinions"], picture: { by: "administrator", values: ["opinions"] } },
  opinions: { totals: [] },
  low_scores: { totals: [] },
  projects: { totals: ["tasks", "tasksDone", "hours"] },
  project_time: { totals: ["hours", "billedHours"], picture: { by: "administrator", values: ["hours"] } },
  project_money: { totals: ["paid", "invoices"], picture: { by: "project", values: ["paid"] } },
};

/** The months that are drawn of a report about fewer of them: a year of which they are a part, up to now if they are in it. */
export const courseOf = (name: ReportName, { from, until }: Span, today: CalendarDate): Span | undefined => {
  const isShort = isBefore(addMonths(until, -3, 1), from);
  if (reports[name].span === null || shapes[name].picture?.by !== "month" || !isShort) return undefined;
  const isRecent = !isBefore(from, usualSpans(today).twelve_months.from);
  return usualSpans(isRecent ? max(today, until) : until).twelve_months;
};

/** All days of a month, or those of it that have come. */
export const monthFrom = (first: CalendarDate, today: CalendarDate): Span => {
  const last = addDays(addMonths(first, 1, 1), -1);
  return { from: first, until: isBefore(today, first) ? last : min(last, today) };
};

const namesOf = (report: ReportName): ReadonlyArray<ColumnName> => Struct.keys(reports[report].columns);

const cellOf = (report: ReportName, row: Row, column: ColumnName): Option.Option<Cell> =>
  Option.flatMap(
    Array.findFirstIndex(namesOf(report), (name) => name === column),
    (index) => Array.get(row, index),
  );

const monthIn = (cell: Cell): string => (cell._tag === "Month" ? cell.value : "");

/** A figure. Amounts in different currencies are never added up. */
export interface Figure {
  readonly currency: Currency | null;
  /** In the smallest unit of the currency. Hours are in hundredths at the most. */
  readonly value: number;
}

const codeOf = (currency: Currency | null): string => currency?.code ?? "";

const figureOf = (cell: Cell): Option.Option<Figure> =>
  Cell.isAnyOf(["Count", "Decimal"])(cell)
    ? Option.some({ currency: null, value: cell.value })
    : Cell.guards.Money(cell)
      ? Option.some({ currency: cell.value.currency, value: cell.value.amount })
      : Option.none();

/** A figure as a cell of the report, so that it is written like those. */
export const asCell = ({ currency, value }: Figure): Cell =>
  currency === null
    ? { _tag: "Decimal", value: Number.round(value, 2) }
    : { _tag: "Money", value: { amount: Amount.Amount.make(value), currency } };

/** The sum of a column, one for each currency. */
export const sumsOf = (report: ReportName, rows: ReadonlyArray<Row>, column: ColumnName): ReadonlyArray<Figure> =>
  pipe(
    Array.map(rows, (row) => Option.flatMap(cellOf(report, row, column), figureOf)),
    Array.getSomes,
    Array.groupBy(({ currency }) => codeOf(currency)),
    Record.values,
    Array.map((figures) => ({
      currency: figures[0].currency,
      value: Number.sumAll(Array.map(figures, Struct.get("value"))),
    })),
  );

/** Whether the sums and the pictures say all that the table does. If there are several months, each has more to say. */
export const isSaidBefore = (report: ReportName, rows: ReadonlyArray<Row>): boolean =>
  shapes[report].isSummed === true &&
  rows.length > 0 &&
  Array.dedupe(Array.getSomes(Array.map(rows, (row) => Option.map(cellOf(report, row, "month"), monthIn)))).length < 2;

export interface Picture {
  readonly currency: Currency | null;
  readonly categories: ReadonlyArray<Cell>;
  /** One value for each category, in whole units. */
  readonly series: ReadonlyArray<{ readonly column: ColumnName; readonly values: ReadonlyArray<number> }>;
  /** Whether only the largest are in it. */
  readonly isCut: boolean;
}

/** More bars than this say less than the table. */
export const mostBars = 10;

/** Time and age go in their own order. */
const ordered: ReadonlyArray<Cell["_tag"]> = ["Month", "Weekday", "Age"];

/** What is drawn of a report, one picture for each currency. */
export const picturesOf = (report: ReportName, rows: ReadonlyArray<Row>): ReadonlyArray<Picture> => {
  const { picture } = shapes[report];
  if (picture === undefined) return [];
  const { by, values } = picture;
  const known = pipe(
    rows,
    Array.map((row) =>
      Option.all({
        category: Option.filter(cellOf(report, row, by), ({ _tag }) => _tag !== "Nothing"),
        figures: Option.all(Array.map(values, (column) => Option.flatMap(cellOf(report, row, column), figureOf))),
      }),
    ),
    Array.getSomes,
  );
  return pipe(
    known,
    Array.groupBy(({ figures }) => codeOf(figures[0]?.currency ?? null)),
    Record.values,
    Array.map((ofCurrency): Picture => {
      const currency = ofCurrency[0].figures[0]?.currency ?? null;
      const unit = 10 ** (currency?.decimals ?? 0);
      // A month has a row for each tax, and a product one for each kind.
      const bars = pipe(
        Array.map(ofCurrency, Struct.get("category")),
        Array.dedupeWith((one, other) => Equal.equals(one, other)),
        Array.map((category) => {
          const same = Array.filter(ofCurrency, (each) => Equal.equals(each.category, category));
          return {
            category,
            heights: Array.map(
              values,
              (_, index) => Number.sumAll(Array.map(same, ({ figures }) => figures[index]?.value ?? 0)) / unit,
            ),
          };
        }),
      );
      const isOrdered = Array.some(bars, ({ category }) => Array.contains(ordered, category._tag));
      const shown = isOrdered
        ? bars
        : Array.take(
            Array.sort(
              bars,
              Order.mapInput(Order.flip(Order.Number), ({ heights }: (typeof bars)[number]) => heights[0] ?? 0),
            ),
            mostBars,
          );
      return {
        currency,
        isCut: shown.length < bars.length,
        categories: Array.map(shown, Struct.get("category")),
        series: Array.map(values, (column, index) => ({
          column,
          values: Array.map(shown, ({ heights }) => heights[index] ?? 0),
        })),
      };
    }),
  );
};

/** Whether a picture says more than the sums above it. One bar alone does not, nor does nothing at all. */
export const isTelling = ({ categories, series }: Picture): boolean =>
  categories.length > 1 && Array.some(series, (each) => Array.some(each.values, (value) => value !== 0));

/** Whether the bars stand side by side, as time goes on. Names need more room, and are below each other. */
export const isUpright = ({ categories }: Picture): boolean => Array.some(categories, ({ _tag }) => _tag === "Month");
