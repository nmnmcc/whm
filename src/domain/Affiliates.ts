/** Customers who bring others, and the commission that they earn. */
import { Schema } from "effect";

import { Positive } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Charge } from "./Charge.ts";
import { Cycle } from "./Cycle.ts";
import { AffiliateId, CommissionId, CustomerId, PayoutId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { OwnPayouts } from "./Payouts.ts";
import { expects } from "./Problem.ts";
import * as Rate from "./Rate.ts";
import { CustomerName, InvoiceName, ServiceName } from "./Reference.ts";
import { Line, OptionalLine, Slug } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";

/**
 * For how many days whoever followed the link of an affiliate counts as brought by them. The link of another one that
 * they follow later takes its place.
 */
export const rememberedDays = 90;

/** What the link of an affiliate ends with, as they choose it themselves. */
export const AffiliateCode = Schema.String.check(Schema.isPattern(/^[a-z0-9]{3,20}$/, expects("affiliate_code")));

export const AffiliateChoice = Schema.Struct({
  /** Links with another code that the affiliate had before lead to nobody any more. */
  code: AffiliateCode,
});
export type AffiliateChoice = typeof AffiliateChoice.Type;

/** What an affiliate has earned, in the currency of the account. */
const balance = {
  /** Can be paid out now. Negative if commission was taken back after it was paid out. */
  payable: Money,
  /** Those who were brought could still get their money back. */
  maturing: Money,
  paidOut: Money,
};

/** What an affiliate earns with each payment of someone they brought. */
export const AffiliateTerms = Schema.Struct({
  commission: Charge,
  /** Whether renewals earn it too. */
  recurring: Schema.Boolean,
});
export type AffiliateTerms = typeof AffiliateTerms.Type;

/** What affiliates earn with a product, whatever they earn with the others. */
export const ProductCommission = Schema.TaggedUnion({
  /** Nothing. */
  None: {},
  Own: AffiliateTerms.fields,
});
export type ProductCommission = typeof ProductCommission.Type;

/** The commission of a product. Without one, affiliates earn with it what they earn with any other. */
export const ProductCommissionChoice = Schema.Struct({ commission: Schema.NullOr(ProductCommission) });
export type ProductCommissionChoice = typeof ProductCommissionChoice.Type;

/** What an affiliate earns with a product of the store. */
export const PromotedProduct = Schema.Struct({
  /** The page of the product is named by its group and by itself. */
  group: Slug,
  slug: Slug,
  name: TranslatedLine,
  /** The shortest cycle in which it can be ordered, and what it costs then. */
  cycle: Cycle,
  price: Money,
  /** Nothing if it earns nothing. */
  terms: Schema.NullOr(AffiliateTerms),
  /** What one payment of that price brings. */
  commission: Money,
});
export type PromotedProduct = typeof PromotedProduct.Type;

/** What the account earns by bringing others, or would earn if it joined. */
export const AffiliateProgram = Schema.Struct({
  ...AffiliateTerms.fields,
  /** For how many days whoever followed the link counts as brought by the affiliate. */
  remembersFor: Schema.Int,
  /** How many days after a payment its commission can be paid out. */
  maturesAfter: Schema.Int,
  /** Less is not paid out. */
  minimum: Money,
  /** Whether it can be sent to a bank account, and not only become credit. */
  toBank: Schema.Boolean,
  products: Schema.Array(PromotedProduct),
});
export type AffiliateProgram = typeof AffiliateProgram.Type;

/** How many months, this one included, an affiliate sees the visits of. */
export const shownMonths = 6;

/** An affiliate as they see themselves. */
export const AffiliateView = Schema.Struct({
  code: Schema.String,
  /** Whoever follows it and orders was brought by the affiliate. */
  link: Schema.URLFromString,
  ...balance,
  /** How many customers they have brought. */
  customers: Schema.Int,
  /** What the last months have brought. */
  lately: Schema.Struct({
    /** How many followed the link in each month, which is named by its first day. The earliest comes first. */
    visitors: Schema.Array(Schema.Struct({ month: CalendarDate, count: Schema.Int })),
    orders: Schema.Int,
    /** For how many invoices the commission was taken back, or the payment. */
    takenBack: Schema.Int,
  }),
  /** What they can have sent to a bank account, and what waits to be sent. */
  payouts: OwnPayouts,
});
export type AffiliateView = typeof AffiliateView.Type;

/** How much of what was earned becomes credit. */
export const PayoutToCredit = Schema.Struct({ amount: Positive });
export type PayoutToCredit = typeof PayoutToCredit.Type;

/** A commission as the affiliate sees it. Who paid is not their business. */
export const CommissionEntry = Schema.Struct({
  id: CommissionId,
  /** What was bought, unless it was erased with the account of whoever bought it. */
  product: Schema.NullOr(TranslatedLine),
  /** Whether it was not the first payment for that. */
  isRenewal: Schema.Boolean,
  /** What the customer has paid for it and not got back, in the currency in which they paid. */
  paid: Money,
  /** The share of that without taxes, or nothing if the commission does not depend on it. */
  rate: Schema.NullOr(Rate.Rate),
  /** What it brings. */
  amount: Money,
  /** The day from which it can be paid out, or nothing if nothing is left of the payment. */
  maturesOn: Schema.NullOr(CalendarDate),
  /** Whether staff have taken it back. */
  reversed: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
});
export type CommissionEntry = typeof CommissionEntry.Type;

export const CommissionState = Schema.Literals(["maturing", "payable", "takenBack"]);
export type CommissionState = typeof CommissionState.Type;

export const stateOf = (
  { maturesOn, reversed }: Pick<CommissionEntry, "maturesOn" | "reversed">,
  today: CalendarDate,
): CommissionState => (reversed || maturesOn === null ? "takenBack" : maturesOn > today ? "maturing" : "payable");

/** The columns of the file with the commissions of an affiliate. */
export const CommissionColumn = Schema.Literals([
  "day",
  "product",
  "payment",
  "share",
  "status",
  "maturesOn",
  "commission",
]);
export type CommissionColumn = typeof CommissionColumn.Type;

export const StaffCommissionEntry = Schema.Struct({
  ...CommissionEntry.fields,
  service: Schema.NullOr(ServiceName),
  invoice: InvoiceName,
  /** Who paid. */
  customer: CustomerName,
});
export type StaffCommissionEntry = typeof StaffCommissionEntry.Type;

export const CommissionFilter = Schema.Struct({ before: Schema.optionalKey(CommissionId) });
export type CommissionFilter = typeof CommissionFilter.Type;

export const PayoutEntry = Schema.Struct({
  id: PayoutId,
  amount: Money,
  /** Under which it was paid, or nothing if it became credit. */
  reference: Schema.NullOr(Schema.String),
  createdAt: Schema.DateTimeUtc,
});
export type PayoutEntry = typeof PayoutEntry.Type;

export const PayoutFilter = Schema.Struct({ before: Schema.optionalKey(PayoutId) });
export type PayoutFilter = typeof PayoutFilter.Type;

/** A line in the list of affiliates. */
export const AffiliateEntry = Schema.Struct({
  id: AffiliateId,
  code: Schema.String,
  customer: CustomerName,
  visitors: Schema.Int,
  ...balance,
});
export type AffiliateEntry = typeof AffiliateEntry.Type;

/** An affiliate as staff see them. */
export const StaffAffiliateView = Schema.Struct({
  ...AffiliateEntry.fields,
  /** What was agreed with them, or else what affiliates earn in general. */
  ...AffiliateTerms.fields,
  /** Whether that was agreed with them, and so holds for every product. */
  isAgreed: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
});
export type StaffAffiliateView = typeof StaffAffiliateView.Type;

/** The customer who becomes an affiliate. */
export const NewAffiliate = Schema.Struct({ customerId: CustomerId });

export const AffiliateFilter = Schema.Struct({
  /** Part of a code or of the name of a customer. */
  search: Schema.optionalKey(OptionalLine),
  before: Schema.optionalKey(AffiliateId),
});
export type AffiliateFilter = typeof AffiliateFilter.Type;

/** How staff pay an affiliate. */
export const Settlement = Schema.TaggedUnion({
  /** All that can be paid out becomes credit. */
  Credit: {},
  /** Staff have paid an amount by themselves, under this reference. */
  External: { amount: Positive, reference: Line },
});
export type Settlement = typeof Settlement.Type;
