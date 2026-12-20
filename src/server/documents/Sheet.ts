/** What is printed, with every word, number and date as it will be read. */
import { Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { Language } from "#domain/Language";

import { Han } from "./Fonts.ts";

/** Lines about one of the parties. Their characters have the shapes of the place they are in. */
const Party = Schema.Struct({ han: Han, name: Schema.String, lines: Schema.Array(Schema.String) });
export type Party = typeof Party.Type;

const Column = Schema.Struct({
  title: Schema.String,
  /** Text takes the room that the others leave. Numbers stand under each other. */
  kind: Schema.Literals(["number", "text", "word"]),
});
const Table = Schema.Struct({ columns: Schema.Array(Column), rows: Schema.Array(Schema.Array(Schema.String)) });
export type Table = typeof Table.Type;

const Fact = Schema.Struct({ label: Schema.String, value: Schema.String });
export type Fact = typeof Fact.Type;

export const Sheet = Schema.Struct({
  language: Language,
  han: Han,
  paper: Schema.Literals(["A4", "LETTER"]),
  /** The day that the file says it was made on, so that printing it again gives the same file. */
  day: CalendarDate,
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
  items: Table,
  sums: Schema.Array(Schema.Struct({ ...Fact.fields, isTotal: Schema.Boolean })),
  payments: Schema.NullOr(Schema.Struct({ title: Schema.String, table: Table })),
  notes: Schema.NullOr(Schema.Struct({ title: Schema.String, text: Schema.String })),
});
export type Sheet = typeof Sheet.Type;
