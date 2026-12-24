/**
 * Reads the files of an import as its plan says. A file that is not what the plan takes it for is a fault of its own, as
 * nothing in it can be trusted then. What is wrong with one line is only wrong with that line.
 */
import {
  Array,
  type DateTime,
  Effect,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  Result,
  Schema,
  Stream,
  String,
  Struct,
} from "effect";
import { Csv } from "effect/encoding";

import {
  type ColumnsOf,
  columnsFor,
  columnsOf,
  ImportFile,
  type ImportFault,
  type ImportPlan,
  type ImportProblem,
  type ImportReport,
  type RowOf,
} from "#domain/Imports";
import * as Problem from "#domain/Problem";

import { asWritten, plain } from "../Csv.ts";

/** The files that somebody has given, as they are. */
export type Files = Readonly<Partial<Record<ImportFile, Uint8Array>>>;

/** What stands in the columns of a line, as it was written. An empty field is none. */
type Cells = Readonly<Record<string, string>>;

/** A line of a file, with the record that it is, or with what is wrong with it. */
export interface Row<File extends ImportFile> {
  readonly line: number;
  readonly cells: Cells;
  readonly read: Result.Result<RowOf<File>, ReadonlyArray<ImportProblem>>;
}

/** The records of a file, without the lines that are none. */
export const readIn = <File extends ImportFile>(rows: ReadonlyArray<Row<File>>): ReadonlyArray<RowOf<File>> =>
  Array.filterMap(rows, Struct.get("read"));

export type Tables = { readonly [File in ImportFile]: ReadonlyArray<Row<File>> };

export interface Reading {
  readonly tables: Tables;
  readonly faults: ReadonlyArray<ImportProblem>;
  readonly ignored: ReadonlyArray<{ readonly file: ImportFile; readonly column: string }>;
}

export const problemIn = (
  file: ImportFile,
  line: number,
  column: string | null,
  fault: ImportFault,
): ImportProblem => ({ file, line, column, fault });

/** People write the names of columns with spaces and capitals of their own. */
const folded = (name: string): string => pipe(name, String.toLowerCase, String.replaceAll(/[\s_-]/g, ""));

/** Spreadsheets of some countries separate fields with a semicolon, as a comma separates decimals there. */
const delimiterOf = (text: string): string => {
  const [head = ""] = /^[^\r\n]*/.exec(text) ?? [];
  const count = (mark: string) => String.split(head, mark).length;
  return Array.max([",", ";", "\t"], Order.mapInput(Order.Number, count));
};

interface Sheet {
  /** The columns that it has of those that mean something here. */
  readonly columns: ReadonlyArray<string>;
  readonly lines: ReadonlyArray<{ readonly line: number; readonly cells: Cells }>;
  readonly faults: ReadonlyArray<ImportProblem>;
  readonly ignored: ReadonlyArray<string>;
}

const broken = (file: ImportFile, line: number, fault: ImportFault): Sheet => ({
  columns: [],
  lines: [],
  faults: [problemIn(file, line, null, fault)],
  ignored: [],
});

const utf8 = new TextDecoder("utf-8", { fatal: true });
const decoded = Option.liftThrowable((bytes: Uint8Array) => utf8.decode(bytes));

/** What a file says. Text of two bytes for each sign can pass as UTF-8, but it has signs that no text has. */
const textOf = (bytes: Uint8Array): Option.Option<string> =>
  Option.filter(decoded(bytes), (text) => !String.includes("\0")(text));

/** How many lines a record takes: a quoted field may have several of its own. */
const height = (cells: ReadonlyArray<string>): number =>
  Array.reduce(cells, 1, (lines, cell) => lines + String.split(cell, /\r\n|\r|\n/).length - 1);

/** Takes a file apart. Every column goes by its name here, also if the file calls it something else. */
const sheetOf = Effect.fnUntraced(function* (file: ImportFile, bytes: Uint8Array, names: Cells) {
  const text = textOf(bytes);
  if (Option.isNone(text)) return broken(file, 1, { _tag: "NotUtf8" });
  const records = yield* Stream.succeed(text.value).pipe(
    Stream.pipeThroughChannel(Csv.decodeString({ delimiter: delimiterOf(text.value), ignoreEmptyLines: false })),
    Stream.runCollect,
    Effect.result,
  );
  if (Result.isFailure(records)) return broken(file, records.failure.line, { _tag: "Unreadable" });
  const [, numbered] = Array.mapAccum(records.success, 1, (line, cells) => [line + height(cells), { line, cells }]);
  const filled = Array.filter(numbered, ({ cells }) => Array.some(cells, String.isNonEmpty));
  if (!Array.isReadonlyArrayNonEmpty(filled)) return broken(file, 1, { _tag: "Unreadable" });
  const [headings, ...rows] = filled;

  const known = columnsOf(file);
  const theirs = new Map(Array.map(known, (column) => [folded(names[column] ?? column), column] as const));
  const columns = Array.map(headings.cells, (heading) => theirs.get(folded(heading)) ?? null);
  const twice = Array.filter(known, (column) => Array.filter(columns, (each) => each === column).length > 1);
  const long = Array.findFirst(rows, ({ cells }) => cells.length > columns.length);
  return {
    columns: Array.intersection(known, Array.filter(columns, Predicate.isNotNull)),
    lines: Array.map(rows, ({ cells, line }) => ({
      line,
      cells: Record.fromEntries(
        Array.filterMap(Array.zip(columns, cells), ([column, cell]) =>
          column === null || String.isEmpty(String.trim(cell))
            ? Result.failVoid
            : Result.succeed([column, asWritten(cell)] as const),
        ),
      ),
    })),
    faults: [
      ...Array.map(twice, (column) => problemIn(file, headings.line, column, { _tag: "TwoColumns" })),
      ...Array.map(Option.toArray(long), ({ line }) => problemIn(file, line, null, { _tag: "Unreadable" })),
    ],
    ignored: Array.filterMap(Array.zip(columns, headings.cells), ([column, heading]) =>
      column === null && String.isNonEmpty(heading) ? Result.succeed(heading) : Result.failVoid,
    ),
  } satisfies Sheet;
});

/** Lines by the names of the columns here. A column that no line has is left out. */
export type Lines = ReadonlyArray<Readonly<Record<string, string>>>;

/** Writes a file that `read` can read without being told anything of it. */
export const fileOf = (file: ImportFile, lines: Lines, ...more: ReadonlyArray<string>): Effect.Effect<Uint8Array> => {
  const columns = Array.filter([...columnsOf(file), ...more], (column) =>
    Array.some(lines, (line) => (line[column] ?? "") !== ""),
  );
  return plain([columns, ...Array.map(lines, (line) => Array.map(columns, (column) => line[column] ?? ""))]);
};

const lineName = (file: ImportFile, line: number): string => `${file}:${line}`;

/**
 * What of the files was refused, as files of their own, so that it can be corrected and taken over later. An invoice
 * keeps its lines. Another column says what is wrong with each.
 */
export const refusedIn = Effect.fn("Reading.refusedIn")(function* (
  files: Files,
  plan: ImportPlan,
  { entries }: Pick<ImportReport, "entries">,
  says: (problem: ImportProblem) => string,
) {
  const refused = Array.filter(entries, ({ outcome }) => outcome === "refused");
  const reasons = Array.groupBy(
    Array.flatMap(refused, ({ kind, line, problems }) =>
      Array.map(problems, (problem) => ({
        name: line === null ? lineName(problem.file, problem.line) : lineName(kind, line),
        text: says(problem),
      })),
    ),
    ({ name }) => name,
  );
  const invoices = new Set(Array.flatMap(refused, ({ id, kind }) => (kind === "invoices" ? [id] : [])));
  const kept = yield* Effect.forEach(
    ImportFile.literals,
    Effect.fnUntraced(function* (file) {
      const bytes = files[file];
      if (bytes === undefined) return [];
      const { lines } = yield* sheetOf(file, bytes, saidOf(plan.columns, file));
      const own = Array.flatMap(lines, ({ cells, line }) => {
        const reason = reasons[lineName(file, line)];
        const isOfInvoice = file === "lines" && invoices.has(cells["invoice"] ?? "");
        if (reason === undefined && !isOfInvoice) return [];
        return [{ ...cells, problem: Array.join(Array.dedupe(Array.map(reason ?? [], ({ text }) => text)), " ") }];
      });
      return Array.isReadonlyArrayEmpty(own) ? [] : [[file, yield* fileOf(file, own, "problem")] as const];
    }),
  );
  return Record.fromEntries(Array.flatten(kept)) satisfies Files;
});

/** What the plan says of a file or a column. A name that nothing has says nothing. */
const saidOf = <A>(said: Readonly<Record<string, Readonly<Record<string, A>>>>, name: string) =>
  Record.get(said, name).pipe(Option.getOrElse((): Readonly<Record<string, A>> => ({})));

/** Reads the files. Those that are missing have no records. */
export const read = Effect.fn("Reading.read")(function* (files: Files, plan: ImportPlan, zone: DateTime.TimeZone) {
  const schemas = columnsFor({ days: plan.days, decimal: plan.decimal, zone });

  const tableOf = Effect.fnUntraced(function* <File extends ImportFile>(file: File, schema: ColumnsOf<File>) {
    const bytes = files[file];
    const sheet: Sheet =
      bytes === undefined
        ? { columns: [], lines: [], faults: [], ignored: [] }
        : yield* sheetOf(file, bytes, saidOf(plan.columns, file));
    const meanings = saidOf(plan.values, file);
    const decode = Schema.decodeUnknownResult(schema, { errors: "all" });
    // A line without anything in it lacks what every line must have.
    const needed = Result.match(decode({}), {
      onFailure: ({ issue }) => Array.fromIterable(Problem.ofIssue(issue).keys()),
      onSuccess: () => [],
    });
    const lacking = Array.isReadonlyArrayEmpty(sheet.columns) ? [] : Array.difference(needed, sheet.columns);
    const rows = Array.map(sheet.lines, ({ cells, line }): Row<File> => {
      const meant = Record.filter(
        Record.map(cells, (cell, column) =>
          Option.getOrElse(Record.get(saidOf(meanings, column), String.trim(cell)), () => cell),
        ),
        String.isNonEmpty,
      );
      return {
        line,
        cells,
        read: Result.mapError(decode(meant), ({ issue }) =>
          Array.map(Array.fromIterable(Problem.ofIssue(issue)), ([path, problem]) =>
            problemIn(file, line, path === "" ? null : path, { _tag: "Field", problem }),
          ),
        ),
      };
    });
    const faults = [
      ...sheet.faults,
      ...Array.map(lacking, (column) => problemIn(file, 1, column, { _tag: "NoColumn" })),
    ];
    return { file, rows, faults, ignored: sheet.ignored };
  });

  const tables = yield* Effect.all({
    customers: tableOf("customers", schemas.customers),
    contacts: tableOf("contacts", schemas.contacts),
    services: tableOf("services", schemas.services),
    domains: tableOf("domains", schemas.domains),
    invoices: tableOf("invoices", schemas.invoices),
    lines: tableOf("lines", schemas.lines),
    payments: tableOf("payments", schemas.payments),
    tickets: tableOf("tickets", schemas.tickets),
    messages: tableOf("messages", schemas.messages),
  });
  const all = Array.map(ImportFile.literals, (file) => tables[file]);
  return {
    tables: {
      customers: tables.customers.rows,
      contacts: tables.contacts.rows,
      services: tables.services.rows,
      domains: tables.domains.rows,
      invoices: tables.invoices.rows,
      lines: tables.lines.rows,
      payments: tables.payments.rows,
      tickets: tables.tickets.rows,
      messages: tables.messages.rows,
    },
    faults: Array.flatMap(all, ({ faults }) => faults),
    ignored: Array.flatMap(all, ({ file, ignored }) => Array.map(ignored, (column) => ({ file, column }))),
  } satisfies Reading;
});
