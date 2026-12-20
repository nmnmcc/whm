/** What a run of the benchmark found out: the form of the files in `results`, and a table of it. */
import { Array, pipe, Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";

export const SideName = Schema.Literals(["wsctl", "paymenter", "fossbilling"]);
export type SideName = typeof SideName.Type;

/** How many cores the program has that is measured. */
export const Cores = Schema.Literals([1, 8]);
export type Cores = typeof Cores.Type;

/**
 * "First" is a page that nobody has asked for before, "repeated" the same page
 * again and again, and "solo" a visitor who is alone and waits for each answer.
 * The "mixed day" is all of it at once, while invoices change.
 */
export const TestName = Schema.Literals([
  "sign-in page",
  "store",
  "first home",
  "first invoices",
  "first invoice",
  "first customer (staff)",
  "first customer (API)",
  "repeated home",
  "repeated invoice",
  "repeated customers (staff)",
  "repeated customer (API)",
  "solo home",
  "solo store",
  "solo customer (staff)",
  "mixed day",
]);
export type TestName = typeof TestName.Type;

export const Figures = Schema.Struct({
  /** Answers in a second. */
  perSecond: Schema.Finite,
  /** In milliseconds, how long half of the answers and 99 % of them took at most. */
  p50: Schema.Finite,
  p99: Schema.Finite,
  /** In milliseconds of a core, what one answer cost the program and its database. */
  cpu: Schema.Finite,
  databaseCpu: Schema.Finite,
  /** In megabytes, what the program held in memory at the end. */
  memory: Schema.Finite,
  /** How long the body of an answer was as it was sent, which is compressed. */
  bytes: Schema.Finite,
});
export type Figures = typeof Figures.Type;

export const Measurement = Schema.Struct({
  cores: Cores,
  test: TestName,
  side: SideName,
  /** How many pages were asked for at the same time. */
  visitors: Schema.Int,
  /** Each is the median of the rounds. */
  ...Figures.fields,
  /** Answers in a second in each round, to see how far they are apart. */
  rounds: Schema.Array(Schema.Finite),
});
export type Measurement = typeof Measurement.Type;

export const Results = Schema.Struct({
  date: CalendarDate,
  /** The commit of wsctl, with `-dirty` behind it if files were changed after it. */
  commit: Schema.NonEmptyString,
  machine: Schema.Struct({
    processor: Schema.NonEmptyString,
    cores: Schema.Int,
    /** In gigabytes. */
    memory: Schema.Finite,
    kernel: Schema.NonEmptyString,
  }),
  sides: Schema.Array(
    Schema.Struct({
      side: SideName,
      version: Schema.NonEmptyString,
      /** What runs it and what stores its data, with their versions. */
      runtime: Schema.NonEmptyString,
      database: Schema.NonEmptyString,
    }),
  ),
  settings: Schema.Struct({
    rounds: Schema.Int,
    /** In seconds, how long a test runs before it is measured, and how long it is measured. */
    warmUp: Schema.Finite,
    measured: Schema.Finite,
    mixedDay: Schema.Finite,
    /** How many invoices change in a second of the mixed day. */
    changes: Schema.Int,
    customers: Schema.Int,
    services: Schema.Int,
    invoices: Schema.Int,
  }),
  measurements: Schema.Array(Measurement),
});
export type Results = typeof Results.Type;

const row = (cells: ReadonlyArray<number | string>) => `| ${Array.join(Array.map(cells, globalThis.String), " | ")} |`;

const header = [
  row(["Cores", "Test", "Side", "Answers/s", "p50 ms", "p99 ms", "CPU ms", "Database CPU ms", "Memory MB", "Bytes"]),
  row(["--:", "---", "---", "--:", "--:", "--:", "--:", "--:", "--:", "--:"]),
];

/** The medians as a table in Markdown. */
export const table = ({ measurements }: Results): string =>
  pipe(
    measurements,
    Array.map((each) =>
      row([
        each.cores,
        each.test,
        each.side,
        each.perSecond,
        each.p50,
        each.p99,
        each.cpu,
        each.databaseCpu,
        each.memory,
        each.bytes,
      ]),
    ),
    Array.prependAll(header),
    Array.join("\n"),
  );
