/** Customers who bring others, and the commission that they earn. */
import { Schema } from "effect";

import { Positive } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Charge } from "./Charge.ts";
import { AffiliateId, CommissionId, CustomerId, PayoutId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { CustomerName, InvoiceName, ServiceName } from "./Reference.ts";
import { Line, OptionalLine } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";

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

/** An affiliate as they see themselves. */
export const AffiliateView = Schema.Struct({
  code: Schema.String,
  /** Whoever follows it and orders was brought by the affiliate. */
  link: Schema.URLFromString,
  visitors: Schema.Int,
  ...AffiliateTerms.fields,
  /** The products of the store with which they earn something else, or nothing. */
  exceptions: Schema.Array(Schema.Struct({ product: TranslatedLine, commission: ProductCommission })),
  ...balance,
  /** Less is not paid out. */
  minimum: Money,
});
export type AffiliateView = typeof AffiliateView.Type;

/** A commission as the affiliate sees it. Who paid is not their business. */
export const CommissionEntry = Schema.Struct({
  id: CommissionId,
  /** What was bought, unless it was erased with the account of whoever bought it. */
  product: Schema.NullOr(TranslatedLine),
  /** The share of what the customer has paid and not got back. */
  amount: Money,
  /** The day from which it can be paid out, or nothing if nothing is left of the payment. */
  maturesOn: Schema.NullOr(CalendarDate),
  /** Whether staff have taken it back. */
  reversed: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
});
export type CommissionEntry = typeof CommissionEntry.Type;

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
