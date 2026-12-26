/** Quotes: offers with lines of their own, to customers and to people who are not customers yet. */
import { Schema, Struct } from "effect";

import { Address } from "./Address.ts";
import * as Amount from "./Amount.ts";
import { CalendarDate, Year } from "./CalendarDate.ts";
import { CartDomain, CartProduct, Nameservers } from "./Cart.ts";
import { Printed } from "./CustomFields.ts";
import { CustomerId, QuoteFileId, QuoteId, QuoteMessageId, ServiceId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Currency, Money } from "./Money.ts";
import { Party } from "./Party.ts";
import * as Rate from "./Rate.ts";
import { CustomerName, InvoiceName, ServiceName } from "./Reference.ts";
import { Registrant } from "./Registrant.ts";
import { SshKey } from "./SshKey.ts";
import * as Tax from "./Tax.ts";
import { Body, CurrencyCode, Email, Line, Notes, OptionalCode, OptionalLine } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { ServiceChange } from "./Upgrades.ts";
import { QuoteStage } from "./Vocabulary.ts";

/**
 * What a customer would order with a quote that they have made of a cart: all that was filled in beside what its lines
 * say. Whoever accepts the quote has it ordered as it stands here.
 */
export const QuotedOrder = Schema.Struct({
  products: Schema.Array(
    Schema.Struct({
      ...Struct.pick(CartProduct.fields, ["domain"]),
      name: TranslatedLine,
      /** The key that gets into it, if it is a server and one was named. */
      sshKey: Schema.NullOr(SshKey),
      /** What was answered to its custom fields. */
      answers: Schema.Array(Printed),
    }),
  ),
  domains: Schema.Array(
    Schema.Struct({
      ...Struct.pick(CartDomain.fields, ["kind", "language", "name"]),
      /**
       * Whether its transfer code is held with the order. Nobody is shown which one, as it would let them move the domain.
       * Nothing if the domain is registered.
       */
      hasTransferCode: Schema.NullOr(Schema.Boolean),
      /** The name servers that it gets, if they are other ones than the usual. */
      nameservers: Nameservers,
      /** What is answered to its registry. */
      answers: Schema.Array(Printed),
    }),
  ),
  /** For whom the domains are registered, if that is somebody else than whoever has the account. */
  registrant: Schema.NullOr(Registrant),
  /** The address of the registrant, line by line as it is written there, without the country. */
  postal: Schema.Array(Schema.String),
  /** What the customer has to say to staff with it. */
  notes: Notes,
  /** The code of the affiliate who brought the customer. */
  referrer: Schema.NullOr(Line),
});
export type QuotedOrder = typeof QuotedOrder.Type;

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
  /**
   * Whether it is what the change of a service costs that the quote offers. Such a quote has one of these lines, and every
   * other quote has none.
   */
  isChange: Schema.optionalKey(Schema.Boolean),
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

/** One of the steps in which the work is done that a quote offers. */
export const QuoteStep = Schema.Struct({
  name: Line,
  /** What it begins with, such as the payment or the step before it. */
  begins: OptionalLine,
  /** For how long it goes on. */
  takes: OptionalLine,
});
export type QuoteStep = typeof QuoteStep.Type;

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
  /** In which steps the work is done, the first one first. None if there is nothing to say about it. */
  steps: Schema.Array(QuoteStep).check(Schema.isMaxLength(50)),
  /** Are printed below the lines. */
  notes: Notes,
  /** Are for nobody but the staff. */
  staffNotes: Notes,
});
export type QuoteInput = typeof QuoteInput.Type;

/** Another plan, term or other options that a quote is to offer for a service. */
export const QuotedChange = Schema.Struct({ serviceId: ServiceId, ...ServiceChange.fields });
export type QuotedChange = typeof QuotedChange.Type;

/** Which version of a quote its reader accepts. One that has changed since has to be read again. */
export const QuoteRead = Schema.Struct({ version: Schema.Int });
export type QuoteRead = typeof QuoteRead.Type;

/** How a customer accepts a quote. */
export const OwnQuoteAcceptance = Schema.Struct({
  ...QuoteRead.fields,
  /** The number of the customer's own order, which the invoices then name. */
  purchaseOrder: OptionalCode,
});
export type OwnQuoteAcceptance = typeof OwnQuoteAcceptance.Type;

/** How a quote is accepted for a customer. */
export const QuoteAcceptance = Schema.Struct({
  ...OwnQuoteAcceptance.fields,
  /** Whether the customer gets a mail about what is to be paid now. */
  notify: Schema.Boolean,
});
export type QuoteAcceptance = typeof QuoteAcceptance.Type;

/** What staff note about a quote that was sent and is not accepted. */
export const QuoteSetback = Schema.Struct({ stage: QuoteStage.pick(["on_hold", "lost", "withdrawn"]) });
export type QuoteSetback = typeof QuoteSetback.Type;

/** What a customer wants of a quote besides an answer. */
export const QuoteWish = Schema.TaggedUnion({
  /** Another quantity of one of its lines, or the work on a certain day. */
  Change: { description: Schema.String, quantity: Schema.Int, on: Schema.NullOr(CalendarDate) },
  /** The same offer once more, as it can no longer be accepted. */
  Again: {},
});
export type QuoteWish = typeof QuoteWish.Type;

export const QuoteMessageInput = Schema.Struct({ message: Body });
export type QuoteMessageInput = typeof QuoteMessageInput.Type;

/** What a customer wants to have changed. Until staff change the quote it can be accepted as it is. */
export const QuoteChange = Schema.Struct({
  ...QuoteRead.fields,
  /** The place of the line among the others, the first of which is 0. */
  line: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  quantity: QuoteLine.fields.quantity,
  /** When the work shall be done. */
  on: Schema.NullOr(CalendarDate),
  message: Body,
});
export type QuoteChange = typeof QuoteChange.Type;

export const QuoteFileView = Schema.Struct({ id: QuoteFileId, name: Schema.String, size: Schema.Int });

/** What one side has written to the other about a quote. */
export const QuoteMessageView = Schema.Struct({
  id: QuoteMessageId,
  /** Whether the operator has written it, and not the customer. */
  isStaff: Schema.Boolean,
  /** Who has written it, unless they are gone. */
  name: Schema.NullOr(Schema.String),
  wish: Schema.NullOr(QuoteWish),
  message: Schema.String,
  files: Schema.Array(QuoteFileView),
  createdAt: Schema.DateTimeUtc,
});
export type QuoteMessageView = typeof QuoteMessageView.Type;

/** A line in a list of quotes. */
export const QuoteEntry = Schema.Struct({
  id: QuoteId,
  number: Schema.String,
  subject: Schema.String,
  stage: QuoteStage,
  validUntil: CalendarDate,
  /** Whether the last day has passed. */
  isExpired: Schema.Boolean,
  /** When it was sent for the last time. */
  sentOn: Schema.NullOr(CalendarDate),
  /** Whether the customer waits for an answer to what they have written about it. */
  isAsked: Schema.Boolean,
});
export type QuoteEntry = typeof QuoteEntry.Type;

/** A line in the list of a customer's quotes. */
export const OwnQuoteEntry = Schema.Struct({
  ...QuoteEntry.fields,
  /** With the taxes of today, or with those of its invoices. */
  total: Money,
  /** What it has become, the one that is due first before the other. */
  invoices: Schema.Array(InvoiceName),
});
export type OwnQuoteEntry = typeof OwnQuoteEntry.Type;

/** A quote as its reader sees it. Its taxes are those of today until it becomes an invoice. */
export const QuoteView = Schema.Struct({
  ...QuoteEntry.fields,
  /** Goes up with each change of the quote. Whoever accepts it says which one they have read. */
  version: Schema.Int,
  createdOn: CalendarDate,
  /** The administrator who has sent it. */
  contact: Schema.NullOr(Schema.String),
  /** Who offers it. */
  seller: Party,
  /** Whom it is for. */
  buyer: Party,
  introduction: Schema.String,
  notes: Schema.String,
  currency: Currency,
  lines: Schema.Array(
    Schema.Struct({
      ...QuoteLine.fields,
      description: Schema.String,
      details: Schema.String,
      /** Is negative where a promotion takes something off. */
      unitPrice: Amount.Amount,
      amount: Amount.Amount,
    }),
  ),
  /** Less the taxes, if the prices contain them. */
  subtotal: Amount.Amount,
  taxes: Schema.Array(Tax.Charged),
  taxInclusive: Schema.Boolean,
  total: Amount.Amount,
  /** With what is due at once and what is due later. */
  deposit: Schema.NullOr(Schema.Struct({ ...Deposit.fields, now: Amount.Amount, rest: Amount.Amount })),
  steps: Schema.Array(QuoteStep),
  /** What it has become, the one that is due first before the other. */
  invoices: Schema.Array(InvoiceName),
  /** What is ordered once it is accepted, if the customer has made it of a cart. */
  order: Schema.NullOr(QuotedOrder),
  /** What both sides have written about it, the first one first. */
  messages: Schema.Array(QuoteMessageView),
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
export const StaffQuoteView = Schema.Struct({
  ...QuoteView.fields,
  recipient: Recipient,
  staffNotes: Schema.String,
  /** The service that it changes once it is accepted and paid. It has none if it changes none, or if that is gone. */
  service: Schema.NullOr(ServiceName),
});
export type StaffQuoteView = typeof StaffQuoteView.Type;

const filter = {
  /** Part of a number or a subject. */
  search: Schema.optionalKey(OptionalLine),
  before: Schema.optionalKey(QuoteId),
};

/** What became of a quote for its customer, for whom one that waits for an answer is another one after its last day. */
export const OwnQuoteState = Schema.Literals([
  "open",
  "expired",
  ...QuoteStage.pick(["on_hold", "accepted", "lost", "withdrawn"]).literals,
]);
export type OwnQuoteState = typeof OwnQuoteState.Type;

export const OwnQuoteFilter = Schema.Struct({
  ...filter,
  state: Schema.optionalKey(OwnQuoteState),
  /** The year in which it was sent. */
  year: Schema.optionalKey(Year),
});
export type OwnQuoteFilter = typeof OwnQuoteFilter.Type;

/** By what the list of a customer's quotes can be narrowed down. */
export const OwnQuoteSummary = Schema.Struct({
  /** The years in which quotes were sent, the latest first. */
  years: Schema.Array(Year),
});
export type OwnQuoteSummary = typeof OwnQuoteSummary.Type;

export const StaffQuoteFilter = Schema.Struct({
  ...filter,
  stage: Schema.optionalKey(QuoteStage),
  customerId: Schema.optionalKey(CustomerId),
});
export type StaffQuoteFilter = typeof StaffQuoteFilter.Type;
