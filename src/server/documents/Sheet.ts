/** What is printed, with every word, number and date as it will be read. */
import { Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { Language } from "#domain/Language";

/** Lines about one of the parties. */
const Party = Schema.Struct({ name: Schema.String, lines: Schema.Array(Schema.String) });
export type Party = typeof Party.Type;

const Column = Schema.Struct({
  title: Schema.String,
  /** Text takes the room that the others leave. Numbers stand under each other. */
  kind: Schema.Literals(["number", "text", "word"]),
});
const Table = Schema.Struct({ columns: Schema.Array(Column), rows: Schema.Array(Schema.Array(Schema.String)) });
export type Table = typeof Table.Type;

const Titled = Schema.Struct({ title: Schema.String, text: Schema.String });

/** Something that was said, such as an answer in a ticket. */
const Said = Schema.Struct({
  name: Schema.String,
  when: Schema.String,
  text: Schema.String,
  /** What came with it. */
  files: Schema.String,
});

const Fact = Schema.Struct({ label: Schema.String, value: Schema.String });
export type Fact = typeof Fact.Type;

export const Sheet = Schema.Struct({
  language: Language,
  paper: Schema.Literals(["A4", "LETTER"]),
  /** The day that the file says it was made on, so that printing it again gives the same file. */
  day: CalendarDate,
  /** What the operator has at the top of the first page, and at the foot of every one. */
  header: Schema.String,
  footer: Schema.String,
  title: Schema.String,
  number: Schema.String,
  status: Schema.NullOr(Schema.Struct({ text: Schema.String, tone: Schema.Literals(["calm", "good", "urgent"]) })),
  seller: Party,
  /** What the buyer is called, such as “Bill to”, and who it is. */
  addressee: Schema.String,
  buyer: Party,
  facts: Schema.Array(Fact),
  /** What it is about, if the lines do not say it. */
  subject: Schema.String,
  /** What is said before the lines. */
  introduction: Schema.String,
  /** There are none where all of it is what was said. */
  items: Schema.NullOr(Table),
  sums: Schema.Array(Schema.Struct({ ...Fact.fields, isTotal: Schema.Boolean })),
  /** Where the money goes, as long as some is missing. */
  payTo: Schema.NullOr(Titled),
  /** Another table below the sums, such as the payments, or the steps of the work. */
  further: Schema.NullOr(Schema.Struct({ title: Schema.String, table: Table })),
  notes: Schema.NullOr(Titled),
  /** What was said to each other, the first before the rest. */
  talk: Schema.Array(Said),
});
export type Sheet = typeof Sheet.Type;

/** What all sheets of an operator have in common. */
export const Stationery = Schema.Struct({
  /** Can be read on white. */
  accent: Schema.String,
  /** The picture as a `data:` address, and the room in points that it may take. */
  logo: Schema.NullOr(Schema.Struct({ picture: Schema.String, width: Schema.Finite, height: Schema.Finite })),
});
export type Stationery = typeof Stationery.Type;

/**
 * The sheets of one file. Each of them begins on a page of its own and counts its own pages. The file of one invoice,
 * credit note or debit note can carry it in the Cross Industry Invoice of EN 16931, which makes it a Factur-X.
 */
export const Printable = Schema.Struct({
  stationery: Stationery,
  sheets: Schema.NonEmptyArray(Sheet),
  facturX: Schema.NullOr(Schema.String),
});
export type Printable = typeof Printable.Type;
