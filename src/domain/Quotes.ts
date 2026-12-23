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
  /** Says more about it on the quote. An invoice has only the description. */
  details: Notes.check(Schema.isMaxLength(1000)),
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

/** The part that is due as soon as a quote is accepted. The rest gets an invoice of its own. */
export const Deposit = Schema.Struct({
  share: Rate.Share.check(Schema.isBetween({ minimum: 1, maximum: Rate.whole - 1 })),
  /** How many days after the deposit the rest is due. */
  restAfter: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3650 })),
});
export type Deposit = typeof Deposit.Type;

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
  /** The proposal in words, above the lines. */
  introduction: Notes,
  lines: Schema.Array(QuoteLine).check(Schema.isMinLength(1), Schema.isMaxLength(200)),
  deposit: Schema.NullOr(Deposit),
  /** Are printed below the lines. */
  notes: Notes,
  /** Are for nobody but the staff. */
  staffNotes: Notes,
});
export type QuoteInput = typeof QuoteInput.Type;

/** Which version of a quote its reader accepts. One that has changed since has to be read again. */
export const QuoteRead = Schema.Struct({ version: Schema.Int });
export type QuoteRead = typeof QuoteRead.Type;

/** How a quote is accepted for a customer. */
export const QuoteAcceptance = Schema.Struct({
  ...QuoteRead.fields,
  /** Whether the customer gets a mail about what is to be paid now. */
  notify: Schema.Boolean,
});
export type QuoteAcceptance = typeof QuoteAcceptance.Type;

/** What staff note about a quote that was sent and is not accepted. */
export const QuoteSetback = Schema.Struct({ stage: QuoteStage.pick(["on_hold", "lost", "withdrawn"]) });
export type QuoteSetback = typeof QuoteSetback.Type;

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
  /** Goes up with each change of the quote. Whoever accepts it says which one they have read. */
  version: Schema.Int,
  createdOn: CalendarDate,
  introduction: Schema.String,
  notes: Schema.String,
  currency: Currency,
  lines: Schema.Array(Schema.Struct({ ...QuoteLine.fields, amount: Amount.Amount })),
  /** Less the taxes, if the prices contain them. */
  subtotal: Amount.Amount,
  taxes: Schema.Array(Tax.Charged),
  taxInclusive: Schema.Boolean,
  total: Amount.Amount,
  /** With what is due at once and what is due later. */
  deposit: Schema.NullOr(Schema.Struct({ ...Deposit.fields, now: Amount.Amount, rest: Amount.Amount })),
  /** What it has become, the one that is due first before the other. */
  invoices: Schema.Array(InvoiceName),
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
export const StaffQuoteView = Schema.Struct({ ...QuoteView.fields, recipient: Recipient, staffNotes: Schema.String });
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
