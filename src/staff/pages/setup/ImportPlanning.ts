/**
 * The plan of an import as a form holds it. What the files call or write otherwise is a list there, and an entry of it can
 * wait for somebody to say what it means here.
 */
import { Array, Option, pipe, Predicate, Record, Result, Schema, SchemaTransformation, String } from "effect";

import { choiceIn, DayOrder, DecimalMark, ImportFile, ImportPlan, type ImportReport } from "#domain/Imports";

/** A column of a file, and what it is called here. Nothing is read from it as long as it is called nothing. */
const Column = Schema.Struct({ file: ImportFile, there: Schema.String, here: Schema.NullOr(Schema.String) });
type Column = typeof Column.Type;

/** What stands in a column of a file, and what it means here. */
const Value = Schema.Struct({ ...Column.fields, column: Schema.String });
type Value = typeof Value.Type;

const Held = Schema.Struct({
  source: Schema.String,
  days: DayOrder,
  decimal: DecimalMark,
  /** Without one, the times are of the company. */
  timeZone: Schema.NullOr(Schema.String),
  columns: Schema.Array(Column),
  values: Schema.Array(Value),
});
type Held = typeof Held.Type;

type Written = typeof ImportPlan.Encoded;

/** The entries by a name of each, with what is made of those that share it. */
const under = <A, B>(
  entries: ReadonlyArray<A>,
  nameOf: (entry: A) => string,
  make: (own: ReadonlyArray<A>) => B,
): Readonly<Record<string, B>> => Record.map(Array.groupBy(entries, nameOf), make);

const meant = <Entry extends Column>(entries: ReadonlyArray<Entry>) =>
  Array.flatMap(entries, ({ here, ...entry }) => (here === null ? [] : [{ ...entry, here }]));

const planOf = ({ columns, timeZone, values, ...plan }: Held): Written => ({
  ...plan,
  ...(timeZone === null ? {} : { timeZone }),
  columns: under(
    meant(columns),
    ({ file }) => file,
    (own) => Record.fromEntries(Array.map(own, ({ here, there }) => [here, there] as const)),
  ),
  values: under(
    meant(values),
    ({ file }) => file,
    (own) =>
      under(
        own,
        ({ column }) => column,
        (same) => Record.fromEntries(Array.map(same, ({ here, there }) => [there, here] as const)),
      ),
  ),
});

/** What a plan says of each file. A file that there cannot be says nothing. */
const ofFiles = <A, B>(
  said: Readonly<Record<string, Readonly<Record<string, A>>>> | undefined,
  make: (file: ImportFile, name: string, what: A) => ReadonlyArray<B>,
): ReadonlyArray<B> =>
  Array.flatMap(ImportFile.literals, (file) =>
    Array.flatMap(Record.toEntries(said?.[file] ?? {}), ([name, what]) => make(file, name, what)),
  );

const heldOf = ({ columns, days = "ymd", decimal = ".", source, timeZone, values }: Written): Held => ({
  source,
  days,
  decimal,
  timeZone: timeZone ?? null,
  columns: ofFiles(columns, (file, here, there) => [{ file, there, here }]),
  values: ofFiles(values, (file, column, meanings) =>
    Array.map(Record.toEntries(meanings), ([there, here]) => ({ file, column, there, here })),
  ),
});

export const PlanInput = Held.pipe(
  Schema.decodeTo(ImportPlan, SchemaTransformation.transform<Written, Held>({ decode: planOf, encode: heldOf })),
);
export type PlanValues = typeof PlanInput.Encoded;

/** The same entry twice is one, and the first of them says what it means. */
const once = <Entry extends Column>(entries: ReadonlyArray<Entry>, nameOf: (entry: Entry) => string) =>
  Array.dedupeWith(entries, (one, other) => one.file === other.file && nameOf(one) === nameOf(other));

/** The word that a value is with other capitals, such as `Monthly`. */
const alike = (file: ImportFile, column: string, value: string): string | null =>
  Option.getOrNull(
    Option.flatMap(choiceIn(file, column), (choice) =>
      choice._tag === "Words"
        ? Array.findFirst(choice.words, (word) => String.toLowerCase(word) === String.toLowerCase(value))
        : Option.none(),
    ),
  );

/** The same plan, with a place for all that a report has found and nobody knows. */
export const withUnknown = (
  { columns, values, ...plan }: PlanValues,
  { ignored, unassigned }: Pick<ImportReport, "ignored" | "unassigned">,
): PlanValues => ({
  ...plan,
  columns: once(
    [...columns, ...Array.map(ignored, ({ column, file }) => ({ file, there: column, here: null }))],
    ({ there }) => there,
  ),
  values: once(
    [
      ...values,
      ...Array.map(unassigned, ({ column, file, value }) => ({
        file,
        column,
        there: value,
        here: alike(file, column, value),
      })),
    ],
    ({ column, there }) => `${column}.${there}`,
  ),
});

/** The names here that are still free for a column of a file. */
export const freeFor = (
  { columns }: Pick<PlanValues, "columns">,
  { file, there }: Pick<Column, "file" | "there">,
  all: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  pipe(
    columns,
    Array.filter((other) => other.file === file && other.there !== there),
    Array.filterMap(({ here }) => (Predicate.isNull(here) ? Result.failVoid : Result.succeed(here))),
    (taken) => Array.difference(all, taken),
  );
