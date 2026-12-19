/** Quotes: offers with lines of their own, to customers and to people who are not customers yet. */
import { Schema } from "effect";

import { Address } from "./Address.ts";
import * as Amount from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { CustomerId, QuoteId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Currency, Money } from "./Money.ts";
import * as Rate from "./Rate.ts";
import { CustomerName, InvoiceName } from "./Reference.ts";
import * as Tax from "./Tax.ts";
import { CurrencyCode, Email, Line, Notes, OptionalCode, OptionalLine } from "./Text.ts";
import { QuoteStage } from "./Vocabulary.ts";

/** Someone without an account. */
export const Prospect = Schema.Struct({
  name: Line,
  company: OptionalLine,
  email: Email,
  /** Decides about the taxes. */
  address: Schema.NullOr(Address),
  taxId: OptionalCode,
  language: Language,
});
export type Prospect = typeof Prospect.Type;

export const QuoteLine = Schema.Struct({
  description: Line,
  quantity: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100_000 })),
  unitPrice: Amount.Price,
  discount: Rate.Share,
  taxable: Schema.Boolean,
});
export type QuoteLine = typeof QuoteLine.Type;

/** What a line costs after its discount. */
export const amountOf = ({
  discount,
  quantity,
  unitPrice,
}: Pick<QuoteLine, "discount" | "quantity" | "unitPrice">): Amount.Amount => {
  const full = Amount.times(unitPrice, quantity);
  return Amount.subtract(full, Rate.of(full, discount));
};

/** For how many days a quote is valid if nobody says otherwise. */
export const usualDays = 30;

export const QuoteInput = Schema.Struct({
  recipient: Schema.TaggedUnion({
    Customer: { id: CustomerId },
    /** Amounts for a customer are in the currency of the account. */
    Prospect: { prospect: Prospect, currency: CurrencyCode },
  }),
  subject: Line,
  /** The last day on which it can be accepted. */
  validUntil: CalendarDate,
  /** Are printed on the quote. */
  notes: Notes,
  lines: Schema.Array(QuoteLine).check(Schema.isMinLength(1), Schema.isMaxLength(200)),
});
export type QuoteInput = typeof QuoteInput.Type;

/** A line in the list of a customer's quotes. */
export const QuoteEntry = Schema.Struct({
  id: QuoteId,
  number: Schema.String,
  subject: Schema.String,
  stage: QuoteStage,
  validUntil: CalendarDate,
  /** Whether the last day has passed. */
  isExpired: Schema.Boolean,
});
export type QuoteEntry = typeof QuoteEntry.Type;

/** A quote as its reader sees it. Its taxes are those of today until it becomes an invoice. */
export const QuoteView = Schema.Struct({
  ...QuoteEntry.fields,
  createdOn: CalendarDate,
  notes: Schema.String,
  currency: Currency,
  lines: Schema.Array(Schema.Struct({ ...QuoteLine.fields, amount: Amount.Amount })),
  /** Less the taxes, if the prices contain them. */
  subtotal: Amount.Amount,
  taxes: Schema.Array(Tax.Charged),
  taxInclusive: Schema.Boolean,
  total: Amount.Amount,
  invoice: Schema.NullOr(InvoiceName),
});
export type QuoteView = typeof QuoteView.Type;

const Recipient = Schema.TaggedUnion({ Customer: CustomerName.fields, Prospect: { prospect: Prospect } });

/** A line in the list of quotes that staff see. */
export const StaffQuoteEntry = Schema.Struct({
  ...QuoteEntry.fields,
  recipient: Recipient,
  /** What the lines cost together, before taxes that are added to it. */
  sum: Money,
});
export type StaffQuoteEntry = typeof StaffQuoteEntry.Type;

/** A quote as staff see it. */
export const StaffQuoteView = Schema.Struct({ ...QuoteView.fields, recipient: Recipient });
export type StaffQuoteView = typeof StaffQuoteView.Type;

export const QuoteFilter = Schema.Struct({
  stage: Schema.optionalKey(QuoteStage),
  before: Schema.optionalKey(QuoteId),
});
export type QuoteFilter = typeof QuoteFilter.Type;

export const StaffQuoteFilter = Schema.Struct({
  ...QuoteFilter.fields,
  /** Part of a number or a subject. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
});
export type StaffQuoteFilter = typeof StaffQuoteFilter.Type;
