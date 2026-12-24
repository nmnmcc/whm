/** Money that customers have sent to their bank account: from their credit, or what they have earned as affiliates. */
import { Schema, String } from "effect";

import { Positive } from "./Amount.ts";
import { isWrongIban } from "./BankTransfers.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { BankAccount, Bic } from "./Electronic.ts";
import { CustomerId, PayoutRequestId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { expects } from "./Problem.ts";
import { CustomerName } from "./Reference.ts";
import { Line, OptionalLine } from "./Text.ts";

/** The bank account of a customer. */
export const PayoutAccount = Schema.Struct({
  holder: Line,
  /** An IBAN, or what the country has instead. */
  number: BankAccount.check(
    Schema.isNonEmpty(),
    Schema.makeFilter((number) => !isWrongIban(number), expects("iban")),
  ),
  /** The name of the bank, or empty. */
  bank: OptionalLine,
  bic: Bic,
});
export type PayoutAccount = typeof PayoutAccount.Type;

/** What is told of a bank account to those who only have to recognize it: its holder, and how its number ends. */
export const AccountEnding = Schema.Struct({ holder: Schema.String, ending: Schema.String });
export type AccountEnding = typeof AccountEnding.Type;

export const endingOf = ({ holder, number }: PayoutAccount): AccountEnding => ({
  holder,
  ending: String.takeRight(4)(number),
});

/** What the money is taken from. */
export const PayoutSource = Schema.Literals(["commission", "credit"]);
export type PayoutSource = typeof PayoutSource.Type;

/** What became of a request. The customer can withdraw it as long as staff have not paid it. */
export const PayoutOutcome = Schema.Literals(["paid", "declined", "withdrawn"]);
export type PayoutOutcome = typeof PayoutOutcome.Type;

/** What a customer wants to have sent. */
export const PayoutWish = Schema.Struct({
  amount: Positive,
  /** Where it goes from now on, or nothing for the account that the last money was to go to. */
  account: Schema.NullOr(PayoutAccount),
});
export type PayoutWish = typeof PayoutWish.Type;

/** A request that waits, as the customer sees it. */
export const OwnPayoutRequest = Schema.Struct({
  id: PayoutRequestId,
  amount: Money,
  account: AccountEnding,
  createdAt: Schema.DateTimeUtc,
});
export type OwnPayoutRequest = typeof OwnPayoutRequest.Type;

/** What a customer can have sent to a bank account from one source. */
export const PayoutOffer = Schema.Struct({
  /** The least that is sent. */
  minimum: Schema.NullOr(Money),
  /** All that there is to send now. */
  available: Money,
  /** The account that the last money was to go to. */
  account: Schema.NullOr(AccountEnding),
});
export type PayoutOffer = typeof PayoutOffer.Type;

/** What can be sent now, unless the operator sends nothing from there, and what waits already. */
export const OwnPayouts = Schema.Struct({
  offer: Schema.NullOr(PayoutOffer),
  waiting: Schema.Array(OwnPayoutRequest),
});
export type OwnPayouts = typeof OwnPayouts.Type;

/** A request as staff see it. */
export const PayoutRequestView = Schema.Struct({
  id: PayoutRequestId,
  customer: CustomerName,
  source: PayoutSource,
  amount: Money,
  account: PayoutAccount,
  /** Nothing while it waits. */
  closed: Schema.NullOr(
    Schema.Struct({
      outcome: PayoutOutcome,
      at: Schema.DateTimeUtc,
      /** Under which it was paid, or why it was declined. */
      note: Schema.String,
    }),
  ),
  createdAt: Schema.DateTimeUtc,
});
export type PayoutRequestView = typeof PayoutRequestView.Type;

/** How a request stands. */
export const PayoutState = Schema.Literals(["waiting", ...PayoutOutcome.literals]);
export type PayoutState = typeof PayoutState.Type;

export const stateOf = ({ closed }: Pick<PayoutRequestView, "closed">): PayoutState => closed?.outcome ?? "waiting";

export const PayoutRequestFilter = Schema.Struct({
  customerId: Schema.optionalKey(CustomerId),
  source: Schema.optionalKey(PayoutSource),
  before: Schema.optionalKey(PayoutRequestId),
});
export type PayoutRequestFilter = typeof PayoutRequestFilter.Type;

/** How staff have paid a request. */
export const PayoutPayment = Schema.Struct({
  /** What stands on the transfer, by which the customer finds it. */
  reference: Line,
  paidOn: CalendarDate,
});
export type PayoutPayment = typeof PayoutPayment.Type;

/** Why staff do not pay a request, which the customer reads. */
export const PayoutRefusal = Schema.Struct({ reason: Line });
export type PayoutRefusal = typeof PayoutRefusal.Type;
