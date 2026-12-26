/** How documents are printed, and which of them stand in one file. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { InvoiceId } from "./Ids.ts";
import { GatewayName } from "./Modules.ts";
import { expects } from "./Problem.ts";
import { some } from "./Several.ts";
import { Line } from "./Text.ts";
import { InvoiceStatus } from "./Vocabulary.ts";

/** The format of the paper, or the one that is usual where the reader is. */
export const PaperChoice = Schema.Literals(["reader", "A4", "Letter"]);
export type PaperChoice = typeof PaperChoice.Type;

/** What the name of a file can have in it. */
export const fileNameParts = ["title", "number", "date", "company"] as const;

/** Without its number, a document would have the name of another one. */
export const FileNamePattern = Line.check(
  Schema.isPattern(/^(?=.*\{\{number\}\})(?:[^{}]|\{\{(?:title|number|date|company)\}\})+$/, expects("document_name")),
);

/** The first page of a document as a picture. Lengths are in points, from the upper left corner. */
export const PagePicture = Schema.Struct({
  width: Schema.Finite,
  height: Schema.Finite,
  /** Where the logo is, if there is one. */
  logo: Schema.NullOr(
    Schema.Struct({
      x: Schema.Finite,
      y: Schema.Finite,
      width: Schema.Finite,
      height: Schema.Finite,
    }),
  ),
  /** Everything else, as outlines in the notation of SVG that are filled, and drawn around as thick as `stroke` says. */
  marks: Schema.Array(
    Schema.Struct({ color: Schema.String, stroke: Schema.NullOr(Schema.Finite), outlines: Schema.String }),
  ),
});
export type PagePicture = typeof PagePicture.Type;

/** How many documents one file can have. Whoever wants more takes them month by month. */
export const mostInFile = 500;

/** The invoices that a customer has chosen for one file. */
export const OwnInvoicesInFile = Schema.Struct({ invoices: some(InvoiceId) });
export type OwnInvoicesInFile = typeof OwnInvoicesInFile.Type;

/** Which invoices are printed into one file. What has no number yet is not among them. */
export const InvoicesInFile = Schema.Struct({
  /** Only these, if they are chosen one by one. */
  invoices: Schema.optionalKey(some(InvoiceId)),
  from: Schema.optionalKey(CalendarDate),
  until: Schema.optionalKey(CalendarDate),
  /** The way in which they were paid, or in which the customer wants to pay. */
  gateway: Schema.optionalKey(GatewayName),
  status: Schema.optionalKey(InvoiceStatus),
});
export type InvoicesInFile = typeof InvoicesInFile.Type;
