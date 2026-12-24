/** What a customer says is wrong with an invoice. */
import { Schema } from "effect";

import { Price } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { InvoiceItemId } from "./Ids.ts";
import { TicketNumber } from "./Support.ts";
import { Body } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";

export const ObjectionKind = Schema.Literals(["amount", "contents", "party", "other"]);
export type ObjectionKind = typeof ObjectionKind.Type;

export const Objection = Schema.Struct({
  kind: ObjectionKind,
  /** The line that is wrong, or null if it is about the whole invoice. */
  itemId: Schema.NullOr(InvoiceItemId),
  /** What the line, or the invoice, should come to. */
  expected: Schema.NullOr(Price),
  message: Body,
});
export type Objection = typeof Objection.Type;

/** Whether a customer has objected to an invoice, or could. */
export const Objecting = Schema.TaggedUnion({
  /** An objection opens a ticket. Until the day the customer gets no reminders and is not charged, if the invoice is unpaid. */
  Possible: { department: TranslatedLine, until: Schema.NullOr(CalendarDate) },
  /** They have, and it goes on in this ticket. */
  Raised: { ticket: TicketNumber },
});
export type Objecting = typeof Objecting.Type;
