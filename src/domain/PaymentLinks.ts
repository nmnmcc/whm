/** Links with which somebody pays invoices of a customer without signing in, and what they see and do with one. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Format } from "./Electronic.ts";
import { InvoiceId, JointPaymentId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { InvoiceGathering, OfferedWay } from "./Payments.ts";
import { Purchases } from "./Purchases.ts";
import { Shares } from "./Tax.ts";
import { Email, Notes } from "./Text.ts";

/** For how many days a link can be good. */
export const LinkDays = Schema.Literals([7, 14, 30, 60]);
export type LinkDays = typeof LinkDays.Type;
export const usualDays: LinkDays = 14;

/** What a customer writes to whoever pays. */
const longestNote = 500;
export const LinkNote = Notes.check(Schema.isMaxLength(longestNote));

/** What somebody who pays with a link gets, and for how long. */
const terms = {
  /** What the customer has to say to whoever pays. It stands in the mail and on the page. */
  note: LinkNote,
  days: LinkDays,
  /** The language of the mails to whoever pays. */
  language: Language,
  /** Whether the mail has the invoices as files. */
  isEnclosed: Schema.Boolean,
};

/** Unpaid invoices that somebody else is to pay. */
export const PaymentLinkInput = Schema.Struct({
  ...InvoiceGathering.fields,
  /** Who gets a mail with the link. If nobody does, the customer passes it on. */
  recipient: Schema.NullOr(Email),
  ...terms,
});
export type PaymentLinkInput = typeof PaymentLinkInput.Type;

/** Somebody else who is to pay what is ordered. They get a mail with a link as soon as it is. */
export const OtherPayer = Schema.Struct({ recipient: Email, ...terms });
export type OtherPayer = typeof OtherPayer.Type;

/** A link that was made. It is told this once, as only its digest is kept. */
export const PaymentLink = Schema.Struct({ id: JointPaymentId, url: Schema.String, until: CalendarDate });
export type PaymentLink = typeof PaymentLink.Type;

/** A link that still is good, as its customer sees it. */
export const OpenLink = Schema.Struct({
  id: JointPaymentId,
  recipient: Schema.NullOr(Email),
  until: CalendarDate,
});
export type OpenLink = typeof OpenLink.Type;

/** An invoice that is paid with a link. */
export const SharedInvoice = Schema.Struct({
  id: InvoiceId,
  number: Schema.String,
  about: Purchases,
  dueOn: CalendarDate,
  /** What is left to pay. */
  balance: Money,
  /** What its customer receives of it. Only for those who receive e-invoices there is one. */
  einvoice: Schema.NullOr(Format),
});
export type SharedInvoice = typeof SharedInvoice.Type;

/** What whoever has a link sees. */
export const SharedPayment = Schema.TaggedUnion({
  /** There is something left to pay. */
  Open: {
    id: JointPaymentId,
    /** The customer whose invoices they are. */
    customer: Schema.String,
    /** The last day on which it can be paid with the link. */
    until: CalendarDate,
    invoices: Schema.Array(SharedInvoice),
    /** What is left to pay for all of them. */
    balance: Money,
    /** What of that is net and what is tax. Null if some of it was paid already, or an invoice was corrected. */
    shares: Schema.NullOr(Shares),
    /** The ways to pay. Nothing while a payment is under way. */
    ways: Schema.NullOr(Schema.Array(OfferedWay)),
    /** The way by which somebody says that the money is on its way. What they were told of it can be looked up there. */
    transfer: Schema.NullOr(GatewayName),
    /** To which address the link was sent. */
    recipient: Schema.NullOr(Email),
    /** What the customer has written, with the name of whoever did. */
    note: Schema.NullOr(Schema.Struct({ from: Schema.String, at: Schema.DateTimeUtc, text: Schema.String })),
  },
  /** Everything is paid. The invoices are named by their numbers. */
  Paid: { customer: Schema.String, numbers: Schema.Array(Schema.String) },
  /** The link was taken back, its time is over, or it never was one. Nobody is told which of them it is. */
  Over: {},
});
export type SharedPayment = typeof SharedPayment.Type;

/** How somebody pays with a link, and where the receipt goes. */
export const SharedCheckout = Schema.Struct({ gateway: GatewayName, email: Email });
export type SharedCheckout = typeof SharedCheckout.Type;
