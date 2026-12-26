/** Links with which somebody leaves a payment method for a customer without signing in, and what is asked with one. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { InvoiceId } from "./Ids.ts";
import { Addressee } from "./Job.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { LinkDays } from "./PaymentLinks.ts";
import { mostGathered } from "./Payments.ts";
import { Email } from "./Text.ts";

/** A payment method that staff ask a customer for. */
export const MethodLinkInput = Schema.Struct({
  /** Who of the account gets a mail with the link. */
  to: Addressee,
  /** For how many days the link is good. */
  days: LinkDays,
  /** With which payment providers it can be kept. Whoever has the link chooses one of them. */
  gateways: Schema.Array(GatewayName).check(Schema.isMinLength(1), Schema.isUnique()),
  /** Unpaid invoices that are charged to it as soon as it is kept. */
  invoices: Schema.Array(InvoiceId).check(Schema.isMaxLength(mostGathered), Schema.isUnique()),
  /** Whether it is charged before those that are kept already. */
  isFirst: Schema.Boolean,
  /** Whether what the customer owes is charged by itself from then on. */
  isAutomatic: Schema.Boolean,
});
export type MethodLinkInput = typeof MethodLinkInput.Type;

/** What staff can ask for with a link, and the one that is good already. A new one takes its place. */
export const MethodLinkView = Schema.Struct({
  open: Schema.NullOr(Schema.Struct({ recipient: Email, until: CalendarDate })),
  /** The payment providers with which a method can be kept by whoever has a link. */
  gateways: Schema.Array(GatewayName),
  /** The unpaid invoices that can be charged to it. */
  invoices: Schema.Array(Schema.Struct({ id: InvoiceId, number: Schema.String, balance: Money })),
  /** Whether what the customer owes is charged by itself now. */
  isAutomatic: Schema.Boolean,
});
export type MethodLinkView = typeof MethodLinkView.Type;

/** What whoever has a link sees. */
export const MethodRequest = Schema.TaggedUnion({
  /** A payment method is asked for. */
  Open: {
    /** The customer for whom it is kept. */
    customer: Schema.String,
    /** The last day on which the link is good. */
    until: CalendarDate,
    gateways: Schema.Array(GatewayName),
    /** What is charged to it as soon as it is kept. */
    invoices: Schema.Array(Schema.Struct({ number: Schema.String, balance: Money })),
    /** The sum of these. */
    total: Money,
    /** Whether what the customer owes is charged by itself from then on. */
    isAutomatic: Schema.Boolean,
  },
  /** One was left with the link, which is used up by that. */
  Kept: {
    customer: Schema.String,
    /** What was to be charged to it. */
    invoices: Schema.Array(Schema.Struct({ number: Schema.String, isPaid: Schema.Boolean })),
  },
  /** The link was taken back, its time is over, or it never was one. Nobody is told which of them it is. */
  Over: {},
});
export type MethodRequest = typeof MethodRequest.Type;
