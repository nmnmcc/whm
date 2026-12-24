/** Why wsctl leaves an unpaid invoice alone: it sends no reminders, charges nothing and adds no fee. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";

export const Hold = Schema.TaggedUnion({
  /** A payment takes some days, such as a bank debit. Meanwhile nothing is suspended either. */
  Payment: {
    /** Both are known if a processor told of the payment, and not if staff did. */
    gateway: Schema.NullOr(Schema.String),
    reference: Schema.NullOr(Schema.String),
    /** The last day on which the payment is waited for. */
    until: CalendarDate,
  },
  /** The customer says that they have sent the money. Then it is as if it were under way, but nobody else has told of it. */
  Transfer: { gateway: Schema.String, until: CalendarDate },
  /** The customer has named a day on which they pay. Until it has passed nothing is suspended either, and they can pay. */
  Promise: { until: CalendarDate },
  /** The customer has moved the charge to the day after this one. They can pay before. */
  Postponed: { until: CalendarDate },
  /** The customer says that it is wrong, and staff look into that. They can pay all the same. */
  Objection: { until: CalendarDate },
  /** Somebody else collects the debt. */
  Collections: {},
});
export type Hold = typeof Hold.Type;

export const HoldKind = Schema.Literals(["Payment", "Transfer", "Promise", "Postponed", "Objection", "Collections"]);
export type HoldKind = typeof HoldKind.Type;

/** A payment that staff know of, such as a transfer that the customer has announced. */
export const PaymentAwaited = Schema.TaggedStruct("Payment", { until: CalendarDate });

/** Why staff want an invoice to be left alone. */
export const HoldInput = Schema.Union([PaymentAwaited, Hold.cases.Collections]);
export type HoldInput = typeof HoldInput.Type;

/** For how many days a payment is waited for if nobody says otherwise. Bank debits take less. */
export const usualWait = 14;

/** Whether a payment for an invoice is under way, so that nobody should pay it again. */
export const isPaying = (hold: HoldKind | null | undefined): boolean => hold === "Payment" || hold === "Transfer";

/**
 * Whether staff may remind of an invoice: not if the money is on its way, if somebody else asks for it, if the customer says
 * that it is wrong, or if it is charged by itself on a day that they have chosen.
 */
export const isRemindable = (hold: HoldKind | null | undefined): boolean =>
  hold === null || hold === undefined || hold === "Promise";

/** The last day on which the money is waited for, during which nothing that the invoice is for is suspended. */
export const waitsUntil = (hold: Hold | null): CalendarDate | null =>
  hold === null || hold._tag === "Collections" ? null : hold.until;
