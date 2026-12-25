/**
 * Tables that staff put together for their own spreadsheets: a kind of record,
 * the columns they want and up to five filters, kept under a name to be run
 * again. Each kind is described once here, by its columns and what is in them;
 * the form, the query and the file follow from that.
 */
import { Array, Option, Predicate, Record, Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Cycle } from "./Cycle.ts";
import { ExportId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { type ModuleKind, ModuleName, type NamedModules } from "./Modules.ts";
import { neededTo, Permission } from "./Permission.ts";
import type { Problem } from "./Problem.ts";
import { Cell, type CellKind } from "./Reports.ts";
import { CountryCode, Line } from "./Text.ts";
import {
  CorrectionKind,
  CustomerStatus,
  DomainStatus,
  InvoiceStatus,
  NewsChoice,
  OrderStatus,
  QuoteStage,
  ServiceStatus,
} from "./Vocabulary.ts";

/** What can be asked of a column, by what is in it. */
const asked = {
  Text: "words",
  Domain: "words",
  Count: "number",
  Decimal: "number",
  Money: "number",
  Day: "day",
  Country: "choice",
  Language: "choice",
  Answer: "choice",
  NewsChoice: "choice",
  CustomerStatus: "choice",
  ServiceStatus: "choice",
  DomainStatus: "choice",
  InvoiceStatus: "choice",
  Document: "choice",
  OrderStatus: "choice",
  QuoteStage: "choice",
  Cycle: "choice",
  Gateway: "choice",
  Registrar: "choice",
} as const satisfies Partial<Record<CellKind, string>>;

/** What a column can hold. Every one of them can be filtered. */
export type Filterable = keyof typeof asked;

/** The values among which a filter chooses. A country is any of them. */
const choices: Partial<Record<Filterable, ReadonlyArray<string>>> = {
  Language: Language.literals,
  Answer: ["true", "false"],
  NewsChoice: NewsChoice.literals,
  CustomerStatus: CustomerStatus.literals,
  ServiceStatus: ServiceStatus.literals,
  DomainStatus: DomainStatus.literals,
  InvoiceStatus: InvoiceStatus.literals,
  Document: CorrectionKind.literals,
  OrderStatus: OrderStatus.literals,
  QuoteStage: QuoteStage.literals,
  Cycle: Cycle.literals,
};

const named = (modules: NamedModules, kind: ModuleKind) =>
  Array.filter(Record.keys(modules), (name) => modules[name]?.kind === kind);

/**
 * The values among which a filter of a column chooses, unless it is a country
 * or nothing to choose. The payment providers and registrars are those that
 * were set up.
 */
export const choicesOf = (kind: Filterable, modules: NamedModules): ReadonlyArray<string> => {
  if (kind === "Gateway") return named(modules, "gateway");
  if (kind === "Registrar") return named(modules, "registrar");
  return choices[kind] ?? [];
};

export const tests = {
  words: ["contains"],
  number: ["atLeast", "atMost"],
  day: ["from", "until"],
  choice: ["is"],
} as const;

/** What sort of value a filter of a column of some kind asks for. */
export const askedOf = (kind: Filterable) => asked[kind];

/** What a filter can ask of a column of some kind. */
export const testsOf = (kind: Filterable): ReadonlyArray<Filter["test"]> => tests[asked[kind]];

/** Every kind of record that can be exported, with its columns in their order. */
export const kinds = {
  customers: {
    customer: "Text",
    company: "Text",
    email: "Text",
    phone: "Text",
    country: "Country",
    language: "Language",
    group: "Text",
    vatNumber: "Text",
    status: "CustomerStatus",
    currency: "Text",
    credit: "Money",
    marketing: "NewsChoice",
    registeredOn: "Day",
    lastSignIn: "Day",
  },
  domains: {
    domain: "Domain",
    customer: "Text",
    email: "Text",
    status: "DomainStatus",
    registrar: "Registrar",
    registeredOn: "Day",
    expiresOn: "Day",
    nextDue: "Day",
    autoRenew: "Answer",
    currency: "Text",
    recurring: "Money",
  },
  invoices: {
    number: "Text",
    customer: "Text",
    email: "Text",
    country: "Country",
    vatNumber: "Text",
    proforma: "Answer",
    past: "Answer",
    status: "InvoiceStatus",
    issuedOn: "Day",
    dueOn: "Day",
    paidOn: "Day",
    currency: "Text",
    subtotal: "Money",
    taxes: "Money",
    total: "Money",
    adjusted: "Money",
    paid: "Money",
    balance: "Money",
  },
  /** What each invoice and each debit note charges for, a row for each line. */
  lines: {
    number: "Text",
    note: "Text",
    customer: "Text",
    email: "Text",
    proforma: "Answer",
    past: "Answer",
    status: "InvoiceStatus",
    issuedOn: "Day",
    description: "Text",
    periodStart: "Day",
    periodEnd: "Day",
    taxed: "Answer",
    currency: "Text",
    amount: "Money",
    credited: "Money",
  },
  /** Credit and debit notes. The amounts of credit notes are negative, so that they add up with those of invoices. */
  corrections: {
    number: "Text",
    kind: "Document",
    invoice: "Text",
    customer: "Text",
    email: "Text",
    country: "Country",
    vatNumber: "Text",
    issuedOn: "Day",
    reason: "Text",
    currency: "Text",
    subtotal: "Money",
    taxes: "Money",
    total: "Money",
  },
  orders: {
    number: "Text",
    customer: "Text",
    email: "Text",
    status: "OrderStatus",
    placedOn: "Day",
    code: "Text",
    invoice: "Text",
    currency: "Text",
    total: "Money",
  },
  quotes: {
    number: "Text",
    subject: "Text",
    customer: "Text",
    email: "Text",
    stage: "QuoteStage",
    writtenOn: "Day",
    validUntil: "Day",
    invoice: "Text",
    currency: "Text",
    subtotal: "Money",
  },
  billables: {
    description: "Text",
    customer: "Text",
    email: "Text",
    writtenOn: "Day",
    hours: "Decimal",
    taxed: "Answer",
    invoice: "Text",
    currency: "Text",
    amount: "Money",
  },
  /** What affiliates have earned. The customer is the affiliate. */
  commissions: {
    customer: "Text",
    email: "Text",
    code: "Text",
    product: "Text",
    invoice: "Text",
    writtenOn: "Day",
    maturesOn: "Day",
    reversed: "Answer",
    currency: "Text",
    amount: "Money",
  },
  services: {
    product: "Text",
    quantity: "Count",
    domain: "Domain",
    customer: "Text",
    email: "Text",
    status: "ServiceStatus",
    server: "Text",
    cycle: "Cycle",
    currency: "Text",
    recurring: "Money",
    registeredOn: "Day",
    nextDue: "Day",
    endsOn: "Day",
  },
  transactions: {
    day: "Day",
    customer: "Text",
    email: "Text",
    invoice: "Text",
    gateway: "Gateway",
    reference: "Text",
    currency: "Text",
    amount: "Money",
    fee: "Money",
    past: "Answer",
  },
} as const satisfies Readonly<Record<string, Readonly<Record<string, Filterable>>>>;

export const ExportKind = Schema.Literals(Struct.keys(kinds));
export type ExportKind = typeof ExportKind.Type;

/**
 * Whoever may see the records of a kind may download their exports, and nobody
 * else, as an export holds them all. Exports are kept for everyone, so that to
 * make, change or remove one is to change what belongs to that part.
 */
export const neededFor: Readonly<Record<ExportKind, Permission>> = {
  customers: "customers",
  domains: "services",
  invoices: "billing",
  lines: "billing",
  corrections: "billing",
  orders: "orders",
  quotes: "billing",
  billables: "billing",
  commissions: "billing",
  services: "services",
  transactions: "billing",
};

/** What somebody has to be allowed to see for what an export tells, also of those that it leaves out. */
export const needsOfExport = ({
  columns,
  filters,
  kind,
}: Pick<ExportInput, "columns" | "filters" | "kind">): Array.NonEmptyReadonlyArray<Permission> =>
  kind === "customers" && Array.contains([...columns, ...Array.map(filters, ({ column }) => column)], "credit")
    ? [neededFor[kind], "billing"]
    : [neededFor[kind]];

export const changingOf = (kind: ExportKind): Permission => neededTo(Permission.literals, "POST", neededFor[kind]);

/** The kinds of which someone may make exports, by what they may do. */
export const kindsFor = (may: (needed: Permission) => boolean): ReadonlyArray<ExportKind> =>
  Array.filter(ExportKind.literals, (kind) => may(changingOf(kind)));

/** The columns of a kind, and of all of them if none is named. */
export type ExportColumn<Kind extends ExportKind = ExportKind> = {
  readonly [K in Kind]: keyof (typeof kinds)[K];
}[Kind];

const unknown: Problem = { _tag: "Unknown" };

const columnSets: ReadonlyArray<Readonly<Record<string, Filterable>>> = Record.values(kinds);

const isExportColumn = (name: string): name is ExportColumn =>
  Array.some(columnSets, (columns) => Predicate.hasProperty(columns, name));

/** A column of any kind. Whether it belongs to the kind is told by the export. */
export const ExportColumn = Schema.String.pipe(
  Schema.refine(isExportColumn, { expected: "a column", problem: unknown }),
);

const columnSetOf = (kind: ExportKind): Readonly<Record<string, Filterable>> => kinds[kind];

/** What is in a column of a kind of record, if the kind has it. */
export const columnOf = (kind: ExportKind, column: string): Option.Option<Filterable> =>
  Record.get(columnSetOf(kind), column);

/** The columns of a kind in their order, with what is in them. */
export const columnsIn = (kind: ExportKind): ReadonlyArray<readonly [ExportColumn, Filterable]> =>
  Array.filter(Record.toEntries(columnSetOf(kind)), (entry): entry is [ExportColumn, Filterable] =>
    isExportColumn(entry[0]),
  );

/** Some columns of a kind with what is in them, in the order in which they were chosen. */
export const columnsOf = (
  kind: ExportKind,
  chosen: ReadonlyArray<ExportColumn>,
): ReadonlyArray<readonly [ExportColumn, Filterable]> =>
  Array.getSomes(
    Array.map(chosen, (column) => Option.map(columnOf(kind, column), (filterable) => [column, filterable] as const)),
  );

/** At most so many filters, as more are hardly ever wanted and a long form helps nobody. */
export const mostFilters = 5;

/** A filter chooses among what the column can hold; whether the column belongs to the kind is told by the export. */
export const Filter = Schema.Union([
  Schema.Struct({ column: ExportColumn, test: Schema.Literal("contains"), value: Line }),
  Schema.Struct({ column: ExportColumn, test: Schema.Literal("is"), value: Schema.String }),
  Schema.Struct({ column: ExportColumn, test: Schema.Literals(tests.number), value: Schema.Finite }),
  Schema.Struct({ column: ExportColumn, test: Schema.Literals(tests.day), value: CalendarDate }),
]);
export type Filter = typeof Filter.Type;

const isCountry = Schema.is(CountryCode);
const isName = Schema.is(ModuleName);

/** Whether a filter may choose a value. Payment providers and registrars come and go with plugins, so any name may be one. */
const isChoice = (filterable: Filterable, value: string) =>
  filterable === "Country"
    ? isCountry(value)
    : filterable === "Gateway" || filterable === "Registrar"
      ? isName(value)
      : Array.contains(choices[filterable] ?? [], value);

/** Whether a filter asks what the column can answer. */
const fits = (kind: ExportKind, { column, test, value }: Filter): boolean =>
  Option.exists(
    columnOf(kind, column),
    (filterable) => Array.contains(testsOf(filterable), test) && (test !== "is" || isChoice(filterable, value)),
  );

const wanted = {
  kind: ExportKind,
  /** In the order in which they stand in the file. */
  columns: Schema.Array(ExportColumn).check(Schema.isMinLength(1), Schema.isUnique()),
  filters: Schema.Array(Filter).check(Schema.isMaxLength(mostFilters)),
};
interface Wanted extends Schema.Struct.Type<typeof wanted> {}

/** Columns and filters belong to the kind. */
const ofItsKind = [
  Schema.makeFilter<Wanted>(
    ({ columns, kind }) =>
      Array.every(columns, (column) => Option.isSome(columnOf(kind, column))) || {
        path: ["columns"],
        issue: "only columns of the kind",
      },
    { expected: "only columns of the kind", problem: unknown },
  ),
  Schema.makeFilter<Wanted>(
    ({ filters, kind }) =>
      Array.every(filters, (filter) => fits(kind, filter)) || {
        path: ["filters"],
        issue: "filters that the columns of the kind can answer",
      },
    { expected: "filters that the columns of the kind can answer", problem: unknown },
  ),
] as const;

/** What an export finds. */
export const ExportContents = Schema.Struct(wanted).check(...ofItsKind);
export type ExportContents = typeof ExportContents.Type;

export const ExportInput = Schema.Struct({ name: Line, ...wanted }).check(...ofItsKind);
export type ExportInput = typeof ExportInput.Type;

export const ExportView = Schema.Struct({ ...ExportInput.fields, id: ExportId });
export type ExportView = typeof ExportView.Type;

/** So many rows are shown of what an export would have. */
export const previewedRows = 6;

export const ExportPreview = Schema.Struct({
  columns: wanted.columns,
  /** The first ones, each with its cells in the order of the columns. */
  rows: Schema.Array(Schema.Array(Cell)),
  /** How many the file would have. */
  count: Schema.Int,
});
export type ExportPreview = typeof ExportPreview.Type;

/** How many rows the file of an export has now. */
export const ExportFigure = Schema.Struct({ id: ExportId, count: Schema.Int });
export type ExportFigure = typeof ExportFigure.Type;
