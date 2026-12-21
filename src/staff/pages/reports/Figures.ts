/** What the rows of a report add up to, and what is drawn of them. */
import { Array, Equal, Number, Option, Order, pipe, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { Currency } from "#domain/Money";
import * as Rate from "#domain/Rate";
import { Cell, type ColumnName, type ReportName, reports } from "#domain/Reports";

export type Row = ReadonlyArray<Cell>;

interface Shape {
  /** The columns whose sums say the most. */
  readonly totals: ReadonlyArray<ColumnName>;
  /** The columns that are drawn, and by what. */
  readonly picture?: { readonly by: ColumnName; readonly values: ReadonlyArray<ColumnName> };
}

export const shapes: Readonly<Record<ReportName, Shape>> = {
  income: { totals: ["net", "received", "refunded", "fees"], picture: { by: "month", values: ["net"] } },
  gateways: { totals: ["net", "received", "refunded", "fees"], picture: { by: "gateway", values: ["net"] } },
  products: { totals: ["sold", "invoiced"], picture: { by: "product", values: ["invoiced"] } },
  recurring: { totals: ["monthly", "active"], picture: { by: "product", values: ["monthly"] } },
  forecast: { totals: ["expected", "renewals"], picture: { by: "month", values: ["expected"] } },
  year_on_year: {
    totals: ["net", "newCustomers", "orders"],
    picture: { by: "month", values: ["net", "netYearBefore"] },
  },
  taxes: { totals: ["charged", "base"], picture: { by: "month", values: ["charged"] } },
  tax_by_country: { totals: ["charged", "base"], picture: { by: "country", values: ["charged"] } },
  reverse_charge: { totals: ["base", "invoices"], picture: { by: "country", values: ["base"] } },
  aging: { totals: ["outstanding", "invoices"], picture: { by: "age", values: ["outstanding"] } },
  customers: { totals: ["newCustomers", "orders"], picture: { by: "month", values: ["newCustomers", "orders"] } },
  countries: { totals: ["customers", "withService", "services"], picture: { by: "country", values: ["customers"] } },
  origins: { totals: ["customers"], picture: { by: "origin", values: ["customers"] } },
  lifetimes: { totals: ["live", "ended"] },
  top_customers: { totals: ["net", "payments"], picture: { by: "customer", values: ["net"] } },
  credit: { totals: ["credit"] },
  promotions: { totals: ["ordered", "orders"], picture: { by: "code", values: ["orders"] } },
  affiliates: { totals: ["earned", "paidOut", "referrals", "visitors"] },
  cancellations: { totals: [] },
  domains: { totals: [] },
  domain_notices: { totals: [] },
  suspended: { totals: [] },
  credit_given: { totals: ["amount"] },
  hosted_domains: { totals: [] },
  daily: { totals: ["newOrders", "invoicesIssued", "invoicesPaid", "ticketsOpened", "cancellations"] },
  servers: { totals: ["active", "suspended", "pending"], picture: { by: "server", values: ["active"] } },
  usage: { totals: [] },
  support: { totals: ["tickets", "stillOpen"], picture: { by: "department", values: ["tickets"] } },
  tags: { totals: ["tickets", "stillOpen"], picture: { by: "tag", values: ["tickets"] } },
  answers: { totals: ["answers"] },
  scores: { totals: ["opinions"], picture: { by: "administrator", values: ["opinions"] } },
  opinions: { totals: [] },
  low_scores: { totals: [] },
  projects: { totals: ["tasks", "tasksDone", "hours"] },
  project_time: { totals: ["hours", "billedHours"], picture: { by: "administrator", values: ["hours"] } },
  project_money: { totals: ["paid", "invoices"], picture: { by: "project", values: ["paid"] } },
};

const namesOf = (report: ReportName): ReadonlyArray<ColumnName> => Struct.keys(reports[report].columns);

const cellOf = (report: ReportName, row: Row, column: ColumnName): Option.Option<Cell> =>
  Option.flatMap(
    Array.findFirstIndex(namesOf(report), (name) => name === column),
    (index) => Array.get(row, index),
  );

/** A figure. Amounts in different currencies are never added up. */
export interface Figure {
  readonly currency: Currency | null;
  /** In the smallest unit of the currency. */
  readonly value: number;
}

const codeOf = (currency: Currency | null): string => currency?.code ?? "";

const figureOf = (cell: Cell): Option.Option<Figure> =>
  Cell.guards.Count(cell)
    ? Option.some({ currency: null, value: cell.value })
    : Cell.guards.Money(cell)
      ? Option.some({ currency: cell.value.currency, value: cell.value.amount })
      : Option.none();

/** A figure as a cell of the report, so that it is written like those. */
export const asCell = ({ currency, value }: Figure): Cell =>
  currency === null
    ? { _tag: "Count", value }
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

/** How much more or less it is than before, as a share of that. Nothing can be said if there was nothing. */
export const changeOf = (
  now: number,
  before: number,
): Option.Option<{ readonly isMore: boolean; readonly share: Rate.Rate }> =>
  before === 0 || now === before
    ? Option.none()
    : Option.some({
        isMore: now > before,
        // In whole percent.
        share: Rate.Rate.make(Math.round(Math.abs((now - before) / before) * 100) * (Rate.whole / 100)),
      });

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
const ordered: ReadonlyArray<Cell["_tag"]> = ["Month", "Age"];

/** What is drawn of a report, one picture for each currency. One bar alone, or nothing at all, makes none. */
export const picturesOf = (report: ReportName, rows: ReadonlyArray<Row>): ReadonlyArray<Picture> => {
  const { picture } = shapes[report];
  if (picture === undefined) return [];
  const { by, values } = picture;
  const drawn = pipe(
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
    drawn,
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
    Array.filter(
      ({ categories, series }) =>
        categories.length > 1 && Array.some(series, (each) => Array.some(each.values, (value) => value !== 0)),
    ),
  );
};

/** Whether the bars stand side by side, as time goes on. Names need more room, and are below each other. */
export const isUpright = ({ categories }: Picture): boolean =>
  Array.some(categories, ({ _tag }) => Array.contains(ordered, _tag));
