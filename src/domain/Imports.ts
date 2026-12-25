/**
 * Taking over what another system knows: customers with the passwords that they have, what they buy, their invoices
 * and payments, and their tickets.
 *
 * Every record comes as a line of a table, and every table is a CSV file: `customers.csv`, `contacts.csv` and so on.
 * Records name each other by the IDs that they have in the other system. wsctl keeps for each what became of it, so
 * that nothing comes twice when an import is done again. An import only adds: what is here already stays as it is.
 */
import {
  Array,
  DateTime,
  Effect,
  Option,
  pipe,
  Predicate,
  Record,
  Result,
  Schema,
  SchemaAST,
  SchemaTransformation,
  String,
  Struct,
} from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Cycle } from "./Cycle.ts";
import { Rule } from "./Errors.ts";
import { AdminId, ImportId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Money } from "./Money.ts";
import { NextNumber } from "./Numbering.ts";
import { Problem } from "./Problem.ts";
import * as Rate from "./Rate.ts";
import { Terms } from "./Terms.ts";
import { Body, CountryCode, CurrencyCode, Email, HostName, Line, Notes, OptionalCode, OptionalLine } from "./Text.ts";
import {
  AccountMailKind,
  CustomerStatus,
  DomainStatus,
  InvoiceStatus,
  Priority,
  ReplyAuthor,
  ServiceStatus,
} from "./Vocabulary.ts";

/** The order of the parts of a day in the files. What separates them does not matter. */
export const DayOrder = Schema.Literals(["ymd", "dmy", "mdy"]);
export type DayOrder = typeof DayOrder.Type;

/** What separates the decimals of an amount in the files. */
export const DecimalMark = Schema.Literals([".", ","]);
export type DecimalMark = typeof DecimalMark.Type;

/** How the files write what can be written in several ways. */
export interface Writing {
  readonly days: DayOrder;
  readonly decimal: DecimalMark;
  /** Where the clock was that the times are of. */
  readonly zone: DateTime.TimeZone;
}

const unknown: Problem = { _tag: "Unknown" };
const notNumber: Problem = { _tag: "NotNumber" };

/** What a record is called in the system that it comes from. */
const SourceId = Schema.String.pipe(Schema.decode(SchemaTransformation.trim())).check(
  Schema.isPattern(/^\P{Cc}{1,200}$/u, { expected: "an ID of at most 200 characters", problem: { _tag: "Unknown" } }),
);

/** A part that a record can do without. An empty field is the same as none. */
const maybe = Schema.optionalKey;

/** A text that is read in another form than it is written in. What cannot be read stays, and the schema behind it says so. */
const reading = (decode: (text: string) => string) =>
  Schema.String.pipe(Schema.decode(SchemaTransformation.transform<string, string>({ decode, encode: (text) => text })));

const answers: Readonly<Record<string, boolean>> = {
  yes: true,
  no: false,
  true: true,
  false: false,
  on: true,
  off: false,
  1: true,
  0: false,
};

/** Yes or no, in one of the ways in which programs say it. */
const Answer = reading((text) => String.toLowerCase(String.trim(text)))
  .check(Schema.makeFilter((text) => Record.has(answers, text), { expected: "yes or no", problem: unknown }))
  .pipe(
    Schema.decodeTo(
      Schema.Boolean,
      SchemaTransformation.transform({ decode: (text) => answers[text] === true, encode: (is) => (is ? "yes" : "no") }),
    ),
  );

/** Several words in one field, with a space, a comma or a semicolon between them. */
const inOneField = <Word>(words: Schema.Codec<ReadonlyArray<Word>, ReadonlyArray<string>>) =>
  Schema.String.pipe(
    Schema.decodeTo(
      words,
      SchemaTransformation.transform<ReadonlyArray<string>, string>({
        decode: (text) => Array.filter(String.split(text, /[\s,;]+/), String.isNonEmpty),
        encode: (all) => Array.join(all, " "),
      }),
    ),
  );

const two = String.padStart(2, "0");

const orders: Readonly<Record<DayOrder, (parts: readonly [string, string, string]) => ReadonlyArray<string>>> = {
  ymd: ([year, month, day]) => [year, month, day],
  dmy: ([day, month, year]) => [year, month, day],
  mdy: ([month, day, year]) => [year, month, day],
};

const written = /^(\d{1,4})\D(\d{1,2})\D(\d{1,4})\D*$/;

/** A day as wsctl writes it, if that is what a text means. */
const isoDay = (text: string, days: DayOrder): string => {
  const [, first = "", second = "", third = ""] = written.exec(String.trim(text)) ?? [];
  // A day that begins with its year means the same everywhere.
  const [year = "", month = "", day = ""] = orders[first.length === 4 ? "ymd" : days]([first, second, third]);
  return year.length === 4 ? `${year}-${two(month)}-${two(day)}` : text;
};

const clock = /^(\S+)[\sT]+(\d{1,2}:\d{2}(?::\d{2})?)$/;

const momentOf = (text: string, { days, zone }: Writing): Option.Option<DateTime.Utc> => {
  const [, day = text, time = "00:00"] = clock.exec(String.trim(text)) ?? [];
  const here = `${isoDay(day, days)}T${String.padStart(8, ":00")(String.length(time) === 4 ? `0${time}` : time)}`;
  return pipe(
    DateTime.makeZoned(here, { timeZone: zone, adjustForTimeZone: true }),
    Option.orElse(() => DateTime.make(text)),
    Option.map(DateTime.toUtc),
  );
};

/** A number without what separates its thousands, with a point before its decimals, and without zeros behind them. */
const plain = (text: string, decimal: DecimalMark): string =>
  pipe(
    decimal === ","
      ? pipe(text, String.replaceAll(/[\s.'’]/g, ""), String.replace(",", "."))
      : String.replaceAll(/[\s,'’]/g, "")(text),
    String.replace(/\.0*$|(\.\d*[1-9])0+$/, "$1"),
  );

/** An amount in the currency of its customer, which is known once all records are read. */
const Decimal = Schema.String.check(
  Schema.isPattern(/^-?\d{1,15}(?:\.\d{1,8})?$/, { expected: "an amount such as 12.50", problem: notNumber }),
);

const address = {
  address1: maybe(Line),
  address2: maybe(Line),
  address3: maybe(Line),
  district: maybe(OptionalLine),
  city: maybe(OptionalLine),
  /** The state, province or the like, by its code or its name. */
  area: maybe(OptionalLine),
  postcode: maybe(OptionalCode),
  country: maybe(CountryCode),
};

/** The columns of each file, with what may stand in them. */
export const columnsFor = (writing: Writing) => {
  const Day = reading((text) => isoDay(text, writing.days)).pipe(Schema.decodeTo(CalendarDate));
  const Sum = reading((text) => plain(text, writing.decimal)).pipe(Schema.decodeTo(Decimal));
  const Percent = Schema.String.pipe(
    Schema.decodeTo(
      Rate.Rate,
      SchemaTransformation.transform({
        decode: (text) => Option.getOrElse(Rate.parse(plain(text, writing.decimal)), () => Number.POSITIVE_INFINITY),
        encode: (rate) => `${rate}`,
      }),
    ),
  );
  const Moment = Schema.String.check(
    Schema.makeFilter((text) => Option.isSome(momentOf(text, writing)), {
      expected: "a day with a time, such as 2026-04-01 13:45",
      problem: { _tag: "Misshapen", shape: "date" },
    }),
  ).pipe(
    Schema.decodeTo(
      Schema.DateTimeUtc,
      SchemaTransformation.transform({
        decode: (text) => Option.getOrElse(momentOf(text, writing), () => DateTime.makeUnsafe(0)),
        encode: DateTime.formatIso,
      }),
    ),
  );
  return {
    customers: Schema.Struct({
      id: SourceId,
      /** Where everything about the account is sent. */
      email: Email,
      name: Line,
      company: maybe(OptionalLine),
      ...address,
      phone: maybe(OptionalLine),
      taxId: maybe(OptionalLine),
      currency: maybe(CurrencyCode),
      language: maybe(Language),
      /** The name of a group of customers here. */
      group: maybe(Line),
      status: maybe(CustomerStatus),
      registeredOn: maybe(Day),
      /** The address with which its owner signs in, if that is another one. Who owns several accounts has it in each. */
      ownerEmail: maybe(Email),
      ownerName: maybe(Line),
      /** What the other system made of the password: bcrypt, Argon2id or PBKDF2. With another one, its owner chooses a new password. */
      passwordHash: maybe(Schema.String),
      /** Whether the owner has shown that the address is theirs. */
      verified: maybe(Answer),
      /** What the customer has paid in advance. */
      credit: maybe(Sum),
      gateway: maybe(OptionalLine),
      ...Record.map(Terms.fields, () => maybe(Answer)),
      marketing: maybe(Answer),
      notes: maybe(Notes),
    }),
    contacts: Schema.Struct({
      id: SourceId,
      customer: SourceId,
      email: Email,
      name: Line,
      company: maybe(OptionalLine),
      ...address,
      phone: maybe(OptionalLine),
      language: maybe(Language),
      /** The kinds of mail that are copied to them. */
      copies: maybe(inOneField(Schema.Array(AccountMailKind))),
    }),
    services: Schema.Struct({
      id: SourceId,
      customer: SourceId,
      /** The service that it is an add-on for. */
      parent: maybe(SourceId),
      /** The product here, by its name or by the last part of its address. */
      product: maybe(Line),
      /** What it is, if it is none of the products. */
      name: maybe(Line),
      /** Whether taxes are charged on it, if it is none of the products. */
      taxed: maybe(Answer),
      quantity: maybe(
        Schema.String.pipe(
          Schema.decodeTo(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000 })),
            SchemaTransformation.transform({ decode: Number, encode: (count) => `${count}` }),
          ),
        ),
      ),
      status: ServiceStatus,
      domain: maybe(HostName),
      username: maybe(OptionalLine),
      password: maybe(Schema.RedactedFromValue(Schema.String)),
      /** The server here, by its name or its host. */
      server: maybe(Line),
      ip: maybe(OptionalLine),
      cycle: Cycle,
      /** What the first period costs, if that is not what each costs. */
      firstAmount: maybe(Sum),
      recurringAmount: maybe(Sum),
      registeredOn: Day,
      /** The first day that is not paid for. */
      paidUntil: maybe(Day),
      endedOn: maybe(Day),
      /** Why it is suspended, for its customer to read. Without a reason, it is because nobody has paid. */
      suspendedFor: maybe(Line),
      overdueExempt: maybe(Answer),
      gateway: maybe(OptionalLine),
      /** The number of its subscription at the payment provider. */
      subscription: maybe(OptionalLine),
      notes: maybe(Notes),
    }),
    domains: Schema.Struct({
      id: SourceId,
      customer: SourceId,
      name: HostName,
      /** The registrar here, by its name. */
      registrar: maybe(Line),
      status: DomainStatus,
      /** For how many years it is renewed. */
      years: maybe(
        Schema.String.pipe(
          Schema.decodeTo(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 })),
            SchemaTransformation.transform({ decode: Number, encode: (count) => `${count}` }),
          ),
        ),
      ),
      firstAmount: maybe(Sum),
      recurringAmount: Sum,
      registeredOn: Day,
      expiresOn: maybe(Day),
      /** The first day that is not paid for. Without it, that is when it expires. */
      paidUntil: maybe(Day),
      endedOn: maybe(Day),
      autoRenew: maybe(Answer),
      nameservers: maybe(inOneField(Schema.Array(HostName))),
      gateway: maybe(OptionalLine),
      notes: maybe(Notes),
    }),
    invoices: Schema.Struct({
      id: SourceId,
      customer: SourceId,
      /** The number by which the books know it. It stays, and is in no sequence of wsctl. */
      number: maybe(Line),
      /** The number of a request for payment that is no invoice yet. It becomes one here when it is paid. */
      proforma: maybe(Line),
      status: InvoiceStatus.pick(["unpaid", "paid", "cancelled", "refunded"]),
      issuedOn: Day,
      dueOn: maybe(Day),
      paidOn: maybe(Day),
      /** With all taxes, and before anything is paid. */
      total: Sum,
      tax1Name: maybe(Line),
      tax1Rate: maybe(Percent),
      tax1: maybe(Sum),
      tax2Name: maybe(Line),
      tax2Rate: maybe(Percent),
      tax2: maybe(Sum),
      /** What of it was paid with what the customer had paid in advance. */
      credit: maybe(Sum),
      gateway: maybe(OptionalLine),
      notes: maybe(Notes),
    }),
    lines: Schema.Struct({
      invoice: SourceId,
      description: Body,
      amount: Sum,
      taxed: maybe(Answer),
      /** The service or the domain that this renews, if the invoice is unpaid. Paying it moves the day until which that is paid. */
      service: maybe(SourceId),
      domain: maybe(SourceId),
    }),
    payments: Schema.Struct({
      id: SourceId,
      customer: SourceId,
      invoice: maybe(SourceId),
      /** The payment provider here, by its name, or any other word for the way it was paid. */
      gateway: maybe(OptionalLine),
      /** What the payment provider or the bank calls it. */
      reference: maybe(OptionalLine),
      paidOn: Day,
      /** Negative if it was paid back. */
      amount: Sum,
      /** What the payment provider kept of it. */
      fee: maybe(Sum),
      /** The payment that is paid back. Without it, one of the same invoice that is large enough. */
      refundOf: maybe(SourceId),
      note: maybe(Notes),
    }),
    tickets: Schema.Struct({
      id: SourceId,
      customer: maybe(SourceId),
      /** Who asked, if it was nobody with an account. */
      guestName: maybe(Line),
      guestEmail: maybe(Email),
      /** By which people name it. */
      number: maybe(Line),
      /** The department here, by its name or its address. */
      department: Line,
      subject: Line,
      /** The status here, by its ID or its name. */
      status: Line,
      priority: maybe(Priority),
      service: maybe(SourceId),
      language: maybe(Language),
    }),
    messages: Schema.Struct({
      id: SourceId,
      ticket: SourceId,
      author: ReplyAuthor,
      /** The administrator here who wrote it, by their name or address. Without one, it is of the company. */
      admin: maybe(Line),
      writtenAt: Moment,
      message: Body,
      /** Whether only staff read it. */
      internal: maybe(Answer),
      /** Whether its marks are those of Markdown. */
      markdown: maybe(Answer),
    }),
  };
};
type Columns = ReturnType<typeof columnsFor>;

/** The columns of one file. */
export type ColumnsOf<File extends ImportFile> = Columns[File];

/** The files of an import, in the order in which their records need each other. */
export const ImportFile = Schema.Literals([
  "customers",
  "contacts",
  "services",
  "domains",
  "invoices",
  "lines",
  "payments",
  "tickets",
  "messages",
]);
export type ImportFile = typeof ImportFile.Type;

/** A line of a file, as its columns say it. */
export type RowOf<File extends ImportFile> = Columns[File]["Type"];

const usual = columnsFor({ days: "ymd", decimal: ".", zone: DateTime.zoneMakeOffset(0) });

/** The columns that a file can have, in their order. */
export const columnsOf = (file: ImportFile): ReadonlyArray<string> => Struct.keys(usual[file].fields);

const Names = Schema.Array(Schema.String);

/** What is here and can be named in the files, each by a name that nothing else of its kind has. */
export const ImportNames = Schema.Struct({
  group: Names,
  currency: Names,
  gateway: Names,
  product: Names,
  server: Names,
  registrar: Names,
  department: Names,
  status: Names,
  admin: Names,
});
export type ImportNames = typeof ImportNames.Type;

const naming: Readonly<Partial<Record<ImportFile, Readonly<Record<string, keyof ImportNames>>>>> = {
  customers: { group: "group", currency: "currency", gateway: "gateway" },
  services: { product: "product", server: "server", gateway: "gateway" },
  domains: { registrar: "registrar", gateway: "gateway" },
  invoices: { gateway: "gateway" },
  payments: { gateway: "gateway" },
  tickets: { department: "department", status: "status" },
  messages: { admin: "admin" },
};

/** The words of which a column has one, if it knows so few. */
const wordsOf = (schema: Schema.Top): ReadonlyArray<string> => {
  const { ast } = Schema.toType(schema);
  if (SchemaAST.isBoolean(ast)) return ["yes", "no"];
  if (!SchemaAST.isUnion(ast)) return [];
  const words = Array.filterMap(ast.types, (type) =>
    SchemaAST.isLiteral(type) && Predicate.isString(type.literal) ? Result.succeed(type.literal) : Result.failVoid,
  );
  return words.length === ast.types.length ? words : [];
};

/** What a column has one of: a few words, the countries, or what is here by its name. */
export type ColumnChoice =
  | { readonly _tag: "Words"; readonly words: Array.NonEmptyReadonlyArray<string> }
  | { readonly _tag: "Country" }
  | { readonly _tag: "Named"; readonly what: keyof ImportNames };

/** What a column has one of, unless anything can stand in it. The plan can say of other words which of these they mean. */
export const choiceIn = (file: ImportFile, column: string): Option.Option<ColumnChoice> => {
  const fields: Readonly<Record<string, Schema.Top>> = usual[file].fields;
  const what = naming[file]?.[column];
  if (what !== undefined) return Option.some({ _tag: "Named", what });
  if (column === "country") return Option.some({ _tag: "Country" });
  return Record.get(fields, column).pipe(
    Option.map(wordsOf),
    Option.filter(Array.isReadonlyArrayNonEmpty),
    Option.map((words) => ({ _tag: "Words", words })),
  );
};

/** Every record but the lines of invoices, which come and go with their invoice, has an ID and is remembered by it. */
export const ImportKind = ImportFile.pick([
  "customers",
  "contacts",
  "services",
  "domains",
  "invoices",
  "payments",
  "tickets",
  "messages",
]);
export type ImportKind = typeof ImportKind.Type;

/** The system that records come from. IDs are only told apart within one. */
export const ImportSource = Schema.String.check(
  Schema.isPattern(/^[a-z0-9][a-z0-9-]{0,39}$/, {
    expected: "a word of small letters, digits and hyphens, such as old-panel",
    problem: { _tag: "Misshapen", shape: "slug" },
  }),
);

/** How the files are read. Without any of it, they have to be as wsctl writes the sample. */
export const ImportPlan = Schema.Struct({
  source: ImportSource,
  days: DayOrder.pipe(Schema.withDecodingDefaultKey(Effect.succeed("ymd" as const))),
  decimal: DecimalMark.pipe(Schema.withDecodingDefaultKey(Effect.succeed("." as const))),
  /** The time zone that the times are of. Without one, it is that of the company. */
  timeZone: Schema.optionalKey(Schema.TimeZoneNamedFromString),
  /** What the columns are called in the files, by their names here: `{"customers": {"email": "E-Mail"}}`. */
  columns: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.String)).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed({})),
  ),
  /** What stands in a column is replaced by what it means here: `{"services": {"product": {"Basic 5 GB": "starter"}}}`. */
  values: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.String))).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed({})),
  ),
});
export type ImportPlan = typeof ImportPlan.Type;

/** What is wrong with a line. */
export const ImportFault = Schema.TaggedUnion({
  /** The file is not written in UTF-8. */
  NotUtf8: {},
  /** The file cannot be read from this line on, as its quotes or its fields are not right. */
  Unreadable: {},
  /** The file lacks a column that its records need. */
  NoColumn: {},
  /** Two columns of the file have this name. */
  TwoColumns: {},
  /** What stands in a column is not what belongs there. */
  Field: { problem: Problem },
  /** There is nothing here of that name. The plan can say what it means. */
  Unassigned: { value: Schema.String },
  /** Another line of the files has the same. */
  Twice: { value: Schema.String },
  /** Something here has it already that did not come from there. */
  Taken: { value: Schema.String },
  /** It names a record that is neither in the files nor came with an import before. */
  NoRecord: { kind: ImportKind, id: Schema.String },
  /** It belongs to a record that is not taken over. */
  Dependent: { kind: ImportKind, id: Schema.String },
  /** It belongs to an account that was erased or deleted here. */
  Gone: { id: Schema.String },
  /** It belongs to another customer than what it names. */
  OfAnother: { kind: ImportKind, id: Schema.String },
  /** Amounts that have to be the same are not. */
  Sum: { expected: Money, found: Money },
  /** It is not paid, though nothing is left to pay for it. */
  Settled: {},
  /** The ticket has no message that both sides see. */
  Silent: {},
  /** Its customer has no address or no telephone number, which whoever a domain is for must have. */
  NoRegistrant: {},
  /** wsctl does not allow it. */
  Rule: { rule: Rule },
});
export type ImportFault = typeof ImportFault.Type;

/** Where something is wrong. A line is counted as a text editor counts it. */
export const ImportProblem = Schema.Struct({
  file: ImportFile,
  line: Schema.Int,
  column: Schema.NullOr(Schema.String),
  fault: ImportFault,
});
export type ImportProblem = typeof ImportProblem.Type;

/** What somebody should know of a record that is taken over all the same. */
export const ImportRemark = Schema.TaggedUnion({
  /** What stood in a column can be used for nothing here, and was left out. */
  LeftOut: { column: Schema.String },
  /** The address lacks its country or its first line, and was left out. */
  NoAddress: {},
  /** So much of an invoice was settled in a way of which the files say nothing. */
  Unexplained: { amount: Money },
  /** So much of a payment went to no invoice. What the customer has in advance says whether it is still theirs. */
  Unallotted: { amount: Money },
  /** The invoice has no lines, so one was made with its total. */
  NoLines: {},
  /** Nobody has paid since this day, and there is no invoice. The daily work will invoice the time since. */
  Unbilled: { since: CalendarDate },
});
export type ImportRemark = typeof ImportRemark.Type;

/**
 * - `added`: it is here now, or would be.
 * - `known`: it came with an import before, and is there as it was then.
 * - `changed`: it came with an import before, and is different there now. What is here stayed as it is.
 * - `refused`: something is wrong with it.
 */
export const ImportOutcome = Schema.Literals(["added", "known", "changed", "refused"]);
export type ImportOutcome = typeof ImportOutcome.Type;

/** What became of a record. */
export const ImportEntry = Schema.Struct({
  kind: ImportKind,
  /** The ID that it has in the other system. */
  id: Schema.String,
  /** Its line in the file of its kind. An invoice of which only lines are there has none. */
  line: Schema.NullOr(Schema.Int),
  outcome: ImportOutcome,
  problems: Schema.Array(ImportProblem),
  remarks: Schema.Array(ImportRemark),
});
export type ImportEntry = typeof ImportEntry.Type;

export const ImportCount = Schema.Struct({
  kind: ImportKind,
  added: Schema.Int,
  known: Schema.Int,
  changed: Schema.Int,
  refused: Schema.Int,
});
export type ImportCount = typeof ImportCount.Type;

/** Money that has to be the same there and here, once everything is taken over. */
export const ImportSum = Schema.Struct({
  /** What invoices ask for that were not cancelled, what customers have paid less what they got back, what is still to be paid, and what they have in advance. */
  of: Schema.Literals(["invoiced", "paid", "open", "credit"]),
  there: Money,
  here: Money,
});
export type ImportSum = typeof ImportSum.Type;

/** What an import does. */
export const ImportMode = Schema.Struct({
  /** Whether it is only tried: everything is done as in earnest and then undone. */
  isTrial: Schema.Boolean,
  /** Whether what cannot be taken over is left out, with all that belongs to it. Otherwise nothing at all is taken over. */
  isPartial: Schema.Boolean,
});
export type ImportMode = typeof ImportMode.Type;

/** What came of an import, or would come of it. */
export const ImportReport = Schema.Struct({
  source: ImportSource,
  ...ImportMode.fields,
  /** Whether anything was written. */
  isDone: Schema.Boolean,
  /** The import as it is kept, if it was done. */
  id: Schema.NullOr(ImportId),
  /** What is wrong with the files themselves. As long as there is anything, no record is looked at. */
  faults: Schema.Array(ImportProblem),
  /** The columns that no record has, by their file. Nothing is read from them. */
  ignored: Schema.Array(Schema.Struct({ file: ImportFile, column: Schema.String })),
  /**
   * What stands in the files where one of a few words or the name of something here belongs, and is none, each once. The
   * plan can say with `values` what it means.
   */
  unassigned: Schema.Array(Schema.Struct({ file: ImportFile, column: Schema.String, value: Schema.String })),
  counts: Schema.Array(ImportCount),
  sums: Schema.Array(ImportSum),
  /** The sequences that go on from a higher number, as an invoice from there has the ones before. */
  numbers: Schema.Array(NextNumber),
  entries: Schema.Array(ImportEntry),
});
export type ImportReport = typeof ImportReport.Type;

/** An import that was done. */
export const ImportView = Schema.Struct({
  id: ImportId,
  source: ImportSource,
  doneAt: Schema.DateTimeUtc,
  /** Who did it, if it was not done at the command line. */
  admin: Schema.NullOr(Schema.Struct({ id: AdminId, name: Schema.String })),
  counts: Schema.Array(ImportCount),
  sums: Schema.Array(ImportSum),
});
export type ImportView = typeof ImportView.Type;

/** Where a record here came from. */
export const OriginView = Schema.Struct({
  source: ImportSource,
  kind: ImportKind,
  id: Schema.String,
  /** Its ID here. */
  record: Schema.String,
  importId: ImportId,
});
export type OriginView = typeof OriginView.Type;

/** Which origins are asked for: those of one import, of one kind, or that of a record here. */
export const OriginSearch = Schema.Struct({
  importId: Schema.optionalKey(ImportId),
  kind: Schema.optionalKey(ImportKind),
  record: Schema.optionalKey(Schema.String.check(Schema.isUUID())),
  /** The list goes on after the origin of this record. */
  before: Schema.optionalKey(Schema.String.check(Schema.isUUID())),
});
export type OriginSearch = typeof OriginSearch.Type;
