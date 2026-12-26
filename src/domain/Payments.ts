/** How customers pay, and how money goes back to them. */
import { Array, Schema, String, Struct } from "effect";

import { Address } from "./Address.ts";
import { Amount, max, min, Positive, Price, subtract, sumAll, zero } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import {
  ActivityId,
  BankAccountId,
  CorrectionId,
  CustomerGroupId,
  CustomerId,
  InvoiceId,
  PayMethodId,
  TransactionId,
} from "./Ids.ts";
import { InvoiceContent } from "./InvoiceContents.ts";
import { GatewayName, Words } from "./Modules.ts";
import { Currency, Money } from "./Money.ts";
import { PositiveOwnAmount } from "./OwnAmount.ts";
import { expects, fitting } from "./Problem.ts";
import { CustomerName, InvoiceName } from "./Reference.ts";
import { SettlementOfPayment } from "./Settlements.ts";
import { CurrencyCode, Line, OptionalLine } from "./Text.ts";
import { TranslatedNotes } from "./Translated.ts";
import { TransactionKind } from "./Vocabulary.ts";

/** A month, written `YYYY-MM`, such as the last one in which a card is valid. Such texts sort as months follow each other. */
export const Month = Schema.String.check(Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])$/, expects("month")));
export type Month = typeof Month.Type;

/** Who has a provider take a payment: the customer, staff in their place, or wsctl by itself on the day of the charge. */
export const PaymentStarter = Schema.Literals(["customer", "staff", "wsctl"]);
export type PaymentStarter = typeof PaymentStarter.Type;

/** A payment method that the processor keeps for the customer. */
export const PayMethodView = Schema.Struct({
  id: PayMethodId,
  gateway: GatewayName,
  /** What the processor tells about it, such as `Visa •••• 4242`. */
  label: Schema.String,
  /** What the customer calls it, if anything. */
  name: Schema.String,
  /** The last month in which it is valid, or nothing if it has no end. */
  expires: Schema.NullOr(Month),
  /** Where its bills go, if not to the address of the account. */
  address: Schema.NullOr(Address),
  /** Since when it is kept. */
  keptAt: Schema.DateTimeUtcFromString,
  /** Whether its processor is still in use. Otherwise it is charged no more. */
  isUsable: Schema.Boolean,
});
export type PayMethodView = typeof PayMethodView.Type;

/** Whether a method has ended, which is so after its last month. */
export const hasEnded = ({ expires }: Pick<PayMethodView, "expires">, today: CalendarDate): boolean =>
  expires !== null && expires < String.slice(0, 7)(today);

/**
 * In which order payment methods are charged. Those that are named come first, as they are named, and the others stay
 * behind them as they were.
 */
export const PayMethodOrder = Schema.Array(PayMethodId).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(100),
  Schema.isUnique(),
);
export type PayMethodOrder = typeof PayMethodOrder.Type;

/** How the invoices of an account are paid by themselves. */
export const Charging = Schema.Struct({
  /** Whether each new invoice takes what it can from the credit. Until the customer decides, it is as the operator has set it. */
  usesCredit: Schema.Boolean,
  /** Whether what is left is charged to a payment method. Otherwise it is paid by hand. */
  isAutomatic: Schema.Boolean,
  /** The most that is charged for one invoice, in the currency of the account. More than that is paid by hand. */
  limit: Schema.NullOr(Positive),
  /** How many days before a charge the account gets a mail about it. With null it gets none. */
  noticeDays: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 30 }))),
  /** Whether the next payment method is charged on the same day if one is declined. */
  chargesNext: Schema.Boolean,
});
export type Charging = typeof Charging.Type;

export const OwnCharging = Schema.Struct({ ...Charging.fields, currency: Currency });
export type OwnCharging = typeof OwnCharging.Type;

/** What was charged to a payment method, or declined by its bank. */
export const OwnCharge = Schema.Struct({
  id: Schema.Union([TransactionId, ActivityId]),
  at: Schema.DateTimeUtcFromString,
  /** What it was for. One payment can pay several invoices. */
  invoices: Schema.Array(Schema.Struct({ id: InvoiceId, number: Schema.String })),
  gateway: Schema.String,
  /** What was charged, such as `Visa •••• 4242`. */
  method: Schema.String,
  amount: Money,
  status: Schema.Literals(["paid", "declined"]),
  /** Whether it can still be paid. */
  isOwed: Schema.Boolean,
});
export type OwnCharge = typeof OwnCharge.Type;

export const OwnChargeFilter = Schema.Struct({ before: Schema.optionalKey(OwnCharge.fields.id) });
export type OwnChargeFilter = typeof OwnChargeFilter.Type;

/** What a list says of the payment method that is charged. */
export const KeptMethod = Schema.Struct(Struct.pick(PayMethodView.fields, ["id", "label", "name", "expires"]));
export type KeptMethod = typeof KeptMethod.Type;

/** What the customer or staff change of a kept payment method. The processor learns of the end and the address. */
export const PayMethodEdit = Schema.Struct({
  name: OptionalLine,
  /** Only cards have an end, and only their holder knows a new one. */
  expires: Schema.NullOr(Month),
  address: Schema.NullOr(Address),
});
export type PayMethodEdit = typeof PayMethodEdit.Type;

/** The languages of the forms of Stripe that wsctl speaks too. */
export const StripeLocale = Schema.Literals(["en", "zh", "zh-TW", "zh-HK", "ja", "de", "fr", "pt-BR"]);
export type StripeLocale = typeof StripeLocale.Type;

/**
 * A form of the processor on the page of wsctl, into which the customer
 * types what only the processor may know. The secret lets the page finish
 * this one payment or this one method to keep, and nothing else.
 */
export const Element = Schema.TaggedUnion({
  Stripe: {
    publishableKey: Schema.String,
    clientSecret: Schema.String,
    locale: StripeLocale,
    intent: Schema.Literals(["payment", "setup"]),
    /** Where the customer goes when it is done, which learns there what came of it. */
    returnUrl: Schema.String,
  },
});
export type Element = typeof Element.Type;

/**
 * A way to pay as customers see it: the name that the operator gave it, and
 * else the words of its provider on the button.
 */
export const WayToPay = Schema.Struct({ gateway: GatewayName, name: TranslatedNotes, pay: Words });
export type WayToPay = typeof WayToPay.Type;

/** A way to pay something, with the currency that it takes instead of the one of the customer, if it takes another. */
export const OfferedWay = Schema.Struct({
  ...WayToPay.fields,
  converts: Schema.NullOr(
    Schema.Struct({
      currency: Currency,
      /** What one unit of the currency of the customer is worth in it. */
      rate: Schema.Finite,
    }),
  ),
});
export type OfferedWay = typeof OfferedWay.Type;

const ofWay = {
  /** What customers read instead of the usual name, in each language that has one. */
  name: TranslatedNotes,
  /** Whether someone who orders can choose it. */
  atOrder: Schema.Boolean,
  /** Whether customers can pay any invoice with it. If not, only those for which it was chosen. */
  atInvoice: Schema.Boolean,
  /** Whether what customers keep with it is charged by itself when something is due. */
  atRenewal: Schema.Boolean,
  /** The currencies of the invoices that it takes. If there are none, any that its provider takes. */
  currencies: Schema.UniqueArray(CurrencyCode).check(Schema.isMaxLength(200)),
  /** The currency in which it takes what is owed in any other, at the rate of the moment. */
  convertsTo: Schema.NullOr(CurrencyCode),
  /** The groups whose customers can pay with it. If there are none, everybody can. */
  groups: Schema.UniqueArray(CustomerGroupId).check(Schema.isMaxLength(200)),
  /** The least that it takes, in the default currency. */
  minimum: Schema.NullOr(PositiveOwnAmount),
  /** The most that it takes, in the default currency. */
  maximum: Schema.NullOr(PositiveOwnAmount),
};

/** What the operator decides about a way to pay, apart from the processor. */
export const WaySettings = Schema.Struct(ofWay).check(
  fitting(
    "maximum",
    "maximum_after_minimum",
    ({ maximum, minimum }) => maximum === null || minimum === null || maximum >= minimum,
  ),
);
export type WaySettings = typeof WaySettings.Type;

/** A way about which the operator has decided nothing. */
export const usualWay: WaySettings = {
  name: {},
  atOrder: true,
  atInvoice: true,
  atRenewal: true,
  currencies: [],
  convertsTo: null,
  groups: [],
  minimum: null,
  maximum: null,
};

export const WayView = Schema.Struct({ gateway: GatewayName, ...ofWay });
export type WayView = typeof WayView.Type;

/** What keeps a way from taking the money of a customer: their currency, or the group that they are in. */
export const WayHindrance = Schema.Literals(["currency", "group"]);
export type WayHindrance = typeof WayHindrance.Type;

/** Which of the ways in use a customer has, in their order. */
export const WaysTried = Schema.Struct({
  customer: Schema.Struct(Struct.pick(CustomerName.fields, ["id", "name"])),
  currency: CurrencyCode,
  ways: Schema.Array(Schema.Struct({ gateway: GatewayName, hindrance: Schema.NullOr(WayHindrance) })),
});
export type WaysTried = typeof WaysTried.Type;

/** What a processor took or gave back in another currency, and what one unit of the customer's was worth in it. */
export const Taken = Schema.Struct({ amount: Money, rate: Schema.Finite });
export type Taken = typeof Taken.Type;

/** How an unpaid invoice can be paid. */
export const WaysToPay = Schema.Struct({
  /** The ways in use, in their order, beginning with the one that the customer has chosen. */
  gateways: Schema.Array(OfferedWay),
  /** The payment methods that can be charged, beginning with the usual one. */
  payMethods: Schema.Array(PayMethodView),
  /** How much the credit of the customer can pay. */
  credit: Amount,
});
export type WaysToPay = typeof WaysToPay.Type;

/** Why a payment did not go through, as far as whoever pays can do something about it and their bank tells it. */
export const FailureCause = Schema.Literals([
  /** The account has not enough money, or the card has no room left for the amount. */
  "funds",
  /** The card has expired. */
  "expired",
  /** The number, the last month or the security code is wrong. */
  "details",
  /** The bank has asked its customer to confirm the payment, and they did not. */
  "unconfirmed",
  /** The bank allows no such payments, such as those over the internet or in another currency. */
  "disallowed",
  /** The bank account is closed or blocked, or its holder has withdrawn the mandate. */
  "closed",
  /** Whoever wanted to pay gave up, or took too long. */
  "abandoned",
  /** The bank has declined it and says no more, or says what is better cleared up with the bank. */
  "declined",
]);
export type FailureCause = typeof FailureCause.Type;

/** What the customer does to pay. */
export const Checkout = Schema.TaggedUnion({
  /** The customer goes to a page of the processor. */
  Redirect: { url: Schema.URLFromString },
  /** The customer pays in a form of the processor on the page. */
  Embedded: { element: Element },
  /** The customer sends the money by themselves. Where to, and how much, is what `GET /payables/:id/transfers/:gateway` says. */
  Transfer: {},
  /** The customer cannot pay in this way from their browser. The text says from which they can. */
  Elsewhere: { text: TranslatedNotes },
  /**
   * The customer scans a code with an app of the telephone, which pays. The
   * page asks meanwhile whether it is paid.
   */
  Scan: { code: Schema.String, text: TranslatedNotes, amount: Money, expiresAt: Schema.NullOr(Schema.DateTimeUtc) },
});
export type Checkout = typeof Checkout.Type;

/** What someone does to have a payment method kept without paying now. */
export const Keeping = Schema.TaggedUnion({
  Redirect: { url: Schema.URLFromString },
  Embedded: { element: Element },
});
export type Keeping = typeof Keeping.Type;

/** Who has a payment method kept: the customer, or staff for them. Each comes back to their own page. */
export const Side = Schema.Literals(["customer", "staff"]);
export type Side = typeof Side.Type;

/** With which processors a payment method can be kept without paying, and whether the reader can remove one. */
export const Keepers = Schema.Struct({ gateways: Schema.Array(GatewayName), canRemove: Schema.Boolean });
export type Keepers = typeof Keepers.Type;

/** What became of a payment method that someone wanted to be kept. If it is not kept yet, the processor will tell. */
export const KeptOutcome = Schema.Literals(["kept", "pending", "failed"]);
export type KeptOutcome = typeof KeptOutcome.Type;

/** What somebody wants of a payment method that they are about to add. */
export const KeepingWishes = Schema.Struct({
  name: OptionalLine,
  address: Schema.NullOr(Address),
  /** How many others are charged before it. Without it, all of them are. */
  position: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 }))),
});
export type KeepingWishes = typeof KeepingWishes.Type;

/** What the page of the kept payment methods shows staff: one in a form, the form for a new one, or what came of one. */
export const PayMethodsSearch = {
  edit: Schema.optionalKey(PayMethodId),
  form: Schema.optionalKey(Schema.Literal("add")),
  kept: Schema.optionalKey(KeptOutcome),
};

/** What became of a payment or a refund that was asked for. If it is not booked yet, the processor will tell later. */
export const Outcome = Schema.Struct({ isBooked: Schema.Boolean });

/** What became of a refund, with the credit notes that it took. */
export const RefundOutcome = Schema.Struct({
  ...Outcome.fields,
  corrections: Schema.Array(Schema.Struct({ id: CorrectionId, number: Schema.String })),
});
export type RefundOutcome = typeof RefundOutcome.Type;

/** What the page of an invoice tells someone who comes back from a processor without having paid. */
export const Unpaid = Schema.Literals(["pending", "failed"]);
export type Unpaid = typeof Unpaid.Type;

/** So many invoices can be paid at once. */
export const mostGathered = 50;

/** Unpaid invoices that are paid at once. Each stays, and gets its part of the money. */
export const InvoiceGathering = Schema.Struct({
  invoices: Schema.Array(InvoiceId).check(Schema.isMinLength(1), Schema.isMaxLength(mostGathered), Schema.isUnique()),
});
export type InvoiceGathering = typeof InvoiceGathering.Type;

export const StaffInvoiceGathering = Schema.Struct({
  ...InvoiceGathering.fields,
  /** Whether the customer gets a mail with the address of the page where they pay. */
  announce: Schema.Boolean,
});
export type StaffInvoiceGathering = typeof StaffInvoiceGathering.Type;

/** What a movement of money is, by what it names and where the money went. */
export const kindOf = ({
  amount,
  refundOf,
  restoreOf,
  strikeOf,
}: {
  readonly amount: number;
  readonly refundOf: TransactionId | null;
  readonly restoreOf: TransactionId | null;
  readonly strikeOf: TransactionId | null;
}): TransactionKind => {
  if (strikeOf !== null) return "strike";
  if (restoreOf !== null) return "restore";
  if (refundOf !== null) return "refund";
  return amount > 0 ? "payment" : "payout";
};

/** How money came or went. */
export const PaidBy = Schema.Struct({
  /** One of the processors, or another way in the words of the staff. */
  gateway: Schema.String,
  /** What was charged or debited, such as `Visa •••• 4242`, or empty if nobody told. */
  method: Schema.String,
});
export type PaidBy = typeof PaidBy.Type;

/** Money that moved for an invoice. The amount is the part of the invoice, and negative if it went back. */
export const PaymentView = Schema.Struct({
  id: TransactionId,
  kind: TransactionKind,
  ...PaidBy.fields,
  reference: Schema.String,
  amount: Amount,
  /** The day on which the money moved. */
  paidOn: CalendarDate,
});
export type PaymentView = typeof PaymentView.Type;

const forStaff = {
  note: Schema.String,
  /** Whether it was taken out of the books, because it never was one. */
  isStruck: Schema.Boolean,
};

/** A payment of an invoice as staff see it. */
export const StaffPaymentView = Schema.Struct({
  ...PaymentView.fields,
  ...forStaff,
  /** What the processor kept of the whole payment. */
  fee: Amount,
  /** What can still be paid back of the part. */
  refundable: Amount,
});
export type StaffPaymentView = typeof StaffPaymentView.Type;

/** A line in the list of all money that moved. */
export const TransactionEntry = Schema.Struct({
  ...PaymentView.fields,
  ...forStaff,
  amount: Money,
  fee: Money,
  /** The invoices that got a part of it. */
  invoices: Schema.Array(InvoiceName),
  customer: CustomerName,
});
export type TransactionEntry = typeof TransactionEntry.Type;

/** Money as it came to an account of the operator. */
export const BankArrival = Schema.Struct({
  account: Schema.Struct({ id: BankAccountId, name: Schema.String }),
  bookedOn: CalendarDate,
  amount: Money,
});
export type BankArrival = typeof BankArrival.Type;

/** Money that moved, and what became of it. All amounts are in the currency of the first. */
export const TransactionView = Schema.Struct({
  ...TransactionEntry.fields,
  /** What each invoice got, or gave back if it is negative, and what it is for. */
  invoices: Schema.Array(
    Schema.Struct({
      ...InvoiceName.fields,
      contents: Schema.Array(InvoiceContent),
      amount: Amount,
      refundable: Amount,
    }),
  ),
  /** What became credit of the customer, or was taken from it. */
  credit: Amount,
  /** What can still be paid back of what no invoice got. */
  refundable: Amount,
  /** The administrator who noted it. Without one, a processor told of it. */
  admin: Schema.NullOr(Schema.String),
  /** Who had the processor take it, as far as that is known. */
  startedBy: Schema.NullOr(PaymentStarter),
  /**
   * Whether its day, way, reference and fee can still be put right. Staff have noted it then, and no accountant has it.
   * The note can always change.
   */
  isEditable: Schema.Boolean,
  /**
   * Whether its amount can be put right, and what it is for. Staff have noted it then, and nothing of it was paid back.
   */
  isCorrectable: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
  /** What was paid back of it, what took it out of the books or put it back, or what it is about itself. */
  related: Schema.Array(PaymentView),
  /** What the processor took, if it was another currency. */
  taken: Schema.NullOr(Taken),
  /** With what the payment provider has sent the money to the bank, if it has told of it. */
  settlement: Schema.NullOr(SettlementOfPayment),
  /** Where it is in the statements of a bank, once it was found there. */
  arrival: Schema.NullOr(BankArrival),
});
export type TransactionView = typeof TransactionView.Type;

/** Which way money went. What was taken out of the books counts where it was, and makes nothing of it. */
export const Direction = Schema.Literals(["in", "out"]);
export type Direction = typeof Direction.Type;

/** Which movements of money are meant. */
export const TransactionSumsFilter = Schema.Struct({
  /** Part of a reference or of the number of an invoice, or what a customer is called. */
  search: Schema.optionalKey(OptionalLine),
  /** The days on which the money moved, both included. */
  from: Schema.optionalKey(CalendarDate),
  until: Schema.optionalKey(CalendarDate),
  /** One of the processors, or another way in the words of the staff. */
  gateway: Schema.optionalKey(Line),
  /** What it is called there, and not only a part of it. */
  reference: Schema.optionalKey(Line),
  direction: Schema.optionalKey(Direction),
  customerId: Schema.optionalKey(CustomerId),
  invoiceId: Schema.optionalKey(InvoiceId),
});
export type TransactionSumsFilter = typeof TransactionSumsFilter.Type;

export const TransactionFilter = Schema.Struct({
  ...TransactionSumsFilter.fields,
  before: Schema.optionalKey(TransactionId),
});
export type TransactionFilter = typeof TransactionFilter.Type;

/** What came in and went out in one currency, and what the processors kept of it. */
export const TransactionSums = Schema.Struct({ received: Money, paidOut: Money, fees: Money });
export type TransactionSums = typeof TransactionSums.Type;

/** What staff note of money that moved without a processor telling so. */
const noted = {
  paidOn: CalendarDate,
  gateway: Line,
  /** Without one, it gets a number that nothing else has. */
  reference: OptionalLine,
  fee: Price,
  note: OptionalLine,
};

const received = { ...noted, amount: Positive };

/** Money that has arrived for an invoice. What is more than is left to pay becomes credit of the customer. */
export const ReceivedPayment = Schema.Struct({
  ...received,
  /** Whether the customer gets a mail that says what has arrived and what it has paid. */
  notify: Schema.Boolean,
});
export type ReceivedPayment = typeof ReceivedPayment.Type;

/** What an invoice gets of some money. */
export const MoneyShare = Schema.Struct({
  id: InvoiceId,
  /** Without an amount, it gets what is left to pay of it, as far as the money goes that is named for no other one. */
  amount: Schema.NullOr(Positive),
});
export type MoneyShare = typeof MoneyShare.Type;

/**
 * What is left of some money, and how much of it each invoice gets. Where no amount is named, one gets what it needs
 * after the other. Less than nothing is left if more is named than there is.
 */
export const sharedOut = (
  money: Amount,
  shares: ReadonlyArray<{ readonly amount: Amount | null; readonly balance: Amount }>,
): readonly [Amount, ReadonlyArray<Amount>] => {
  const named = sumAll(Array.map(shares, ({ amount }) => amount ?? zero));
  return Array.mapAccum(shares, subtract(money, named), (left, { amount, balance }) => {
    if (amount !== null) return [left, amount];
    const part = max(min(left, balance), zero);
    return [subtract(left, part), part];
  });
};

/** Money that has arrived from a customer. */
export const MoneyIn = Schema.Struct({
  ...received,
  /** The unpaid invoices that it pays. */
  invoices: Schema.Array(MoneyShare),
  /** Whether what is left becomes credit of the customer. Otherwise it is only noted. */
  asCredit: Schema.Boolean,
  /** Whether the customer gets a mail that says what has arrived and what it has paid. */
  notify: Schema.Boolean,
});
export type MoneyIn = typeof MoneyIn.Type;

/** Money that staff have paid to a customer. */
export const MoneyOut = Schema.Struct({
  ...received,
  /** Whether it is taken from the credit of the customer. Otherwise it is only noted. */
  fromCredit: Schema.Boolean,
  /** Whether the customer gets a mail about it. */
  notify: Schema.Boolean,
});
export type MoneyOut = typeof MoneyOut.Type;

/** What staff can put right about money that moved, which stays the same money for the same invoices. */
export const TransactionEdit = Schema.Struct(noted);
export type TransactionEdit = typeof TransactionEdit.Type;

/** How money really moved that staff have noted in another way. */
export const TransactionCorrection = Schema.Struct({
  ...received,
  /**
   * The invoices that a payment is for, one after the other. Each gets what is left to pay of it, until the money is used
   * up. What was paid to the customer is for none.
   */
  invoices: Schema.UniqueArray(InvoiceId),
  /** Whether what no invoice gets becomes credit of the customer, or is taken from it if it was paid to them. */
  asCredit: Schema.Boolean,
  /** Whether the customer gets a mail that says what is noted now. */
  notify: Schema.Boolean,
});
export type TransactionCorrection = typeof TransactionCorrection.Type;

/** How money goes back to a customer. */
export const Way = Schema.TaggedUnion({
  /** It becomes credit. */
  Credit: {},
  /** The processor of the payment pays it back. */
  Gateway: {},
  /** Staff have paid it back by themselves, under this reference or none. */
  External: { reference: OptionalLine },
});
export type Way = typeof Way.Type;

export const Refund = Schema.Struct({
  amount: Positive,
  way: Way,
  /** Which invoice gives its part back. Without one, it is first what no invoice got, and then the newest invoice. */
  invoiceId: Schema.optionalKey(InvoiceId),
  /** Is printed on the credit note, if the refund needs one. Without it, the note says only that money went back. */
  reason: OptionalLine,
  /** Whether the customer gets a mail about it. */
  notify: Schema.Boolean,
});
export type Refund = typeof Refund.Type;
