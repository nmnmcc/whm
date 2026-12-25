/** Closing an account by its owner: what has to be over before, and what follows from it. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import type { Rule } from "./Errors.ts";
import { Money } from "./Money.ts";
import { DomainName, InvoiceName, OrderName, ServiceName } from "./Reference.ts";

/** The day on which it is over, if it ends by itself. */
const endsOn = Schema.NullOr(CalendarDate);

export const ClosingView = Schema.Struct({
  services: Schema.Array(Schema.Struct({ ...ServiceName.fields, endsOn })),
  domains: Schema.Array(Schema.Struct({ ...DomainName.fields, endsOn })),
  orders: Schema.Array(OrderName),
  /** Those that nobody has paid yet, with what is left of them. */
  invoices: Schema.Array(Schema.Struct({ ...InvoiceName.fields, balance: Money })),
  /** What the account holds for its customer. */
  credit: Money,
  /** Whether money is still to be sent to the bank account of the customer. */
  hasPayout: Schema.Boolean,
  /** Whether a dispute about a payment is not decided. */
  hasDispute: Schema.Boolean,
  /** How many people get into the account until then. */
  members: Schema.Int,
});
export type ClosingView = typeof ClosingView.Type;

/** Why the account cannot be closed yet. Nothing if it can. */
export const obstacleOf = ({
  credit,
  domains,
  hasDispute,
  hasPayout,
  invoices,
  orders,
  services,
}: ClosingView): Rule | null =>
  services.length + domains.length + orders.length + invoices.length > 0
    ? "account_in_use"
    : credit.amount > 0
      ? "account_has_credit"
      : hasPayout
        ? "account_has_payouts"
        : hasDispute
          ? "account_disputed"
          : null;
