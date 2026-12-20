/** The accounts of customers: what they say about themselves, what staff note, and who else may use them. */
import { Schema } from "effect";

import { Address } from "./Address.ts";
import { Amount } from "./Amount.ts";
import { ContactId, CustomerGroupId, CustomerId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Currency, Money } from "./Money.ts";
import { NewPassword } from "./Password.ts";
import { Phone } from "./Phone.ts";
import { Share } from "./Rate.ts";
import { CustomerName, GroupName } from "./Reference.ts";
import { TaxIdState } from "./TaxId.ts";
import { CountryCode, CurrencyCode, Email, Line, Notes, OptionalCode, OptionalLine, ZoneName } from "./Text.ts";
import { ContactMailKind, ContactPermission, CustomerStatus, Hue } from "./Vocabulary.ts";

const profile = {
  /** The whole name, written as its bearer writes it. */
  name: Line,
  company: OptionalLine,
  address: Schema.NullOr(Address),
  phone: Schema.NullOr(Phone),
  taxId: OptionalCode,
  language: Language,
  /** Where the customer lives, if that is not where the operator does. */
  timeZone: Schema.NullOr(ZoneName),
  /** Whether news and offers are welcome. */
  marketing: Schema.Boolean,
};

/** What a customer says about themselves. */
export const Profile = Schema.Struct(profile);
export type Profile = typeof Profile.Type;

/** What someone fills in to become a customer. */
export const Registration = Schema.Struct({
  ...profile,
  address: Address,
  email: Email,
  password: NewPassword,
  currency: CurrencyCode,
});
export type Registration = typeof Registration.Type;

/** An account that staff make. The customer gets a link to choose a password. */
export const NewCustomer = Schema.Struct({ ...profile, email: Email, currency: CurrencyCode });
export type NewCustomer = typeof NewCustomer.Type;

/** What staff change. */
export const CustomerEdit = Schema.Struct({
  ...profile,
  email: Email,
  currency: CurrencyCode,
  groupId: Schema.NullOr(CustomerGroupId),
  taxExempt: Schema.Boolean,
  lateFeeExempt: Schema.Boolean,
  /** Never suspended or ended for not paying. */
  overdueExempt: Schema.Boolean,
  /** Whether each service and each domain is renewed with an invoice of its own. */
  separateInvoices: Schema.Boolean,
  /** Whether lines of an invoice that are alike are shown one by one. */
  separateLines: Schema.Boolean,
  notes: Notes,
});
export type CustomerEdit = typeof CustomerEdit.Type;

/** The account as its customer sees it. */
export const AccountView = Schema.Struct({
  ...profile,
  taxIdState: Schema.NullOr(TaxIdState),
  email: Email,
  isVerified: Schema.Boolean,
  currency: CurrencyCode,
  credit: Amount,
  createdAt: Schema.DateTimeUtc,
});

/** How someone signs in. */
export const SignInView = Schema.Struct({ email: Email, hasTotp: Schema.Boolean });

/** The account as staff see it. */
export const CustomerView = Schema.Struct({
  ...CustomerEdit.fields,
  id: CustomerId,
  /** The lines of the address in the order of its country, as on a letter. */
  postal: Schema.Array(Schema.String),
  status: CustomerStatus,
  credit: Money,
  /** What is still to be paid for the invoices that were issued. */
  unpaid: Money,
  /** Nothing if nobody is asked about such a number. */
  taxIdState: Schema.NullOr(TaxIdState),
  isVerified: Schema.Boolean,
  hasPassword: Schema.Boolean,
  hasTotp: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
  lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
});

/** How staff count invoices: an unpaid one is open until its day is over, and overdue after. */
export const InvoiceStanding = Schema.Literals(["paid", "open", "overdue", "draft", "cancelled", "refunded"]);
export type InvoiceStanding = typeof InvoiceStanding.Type;

/** How many records of a kind are still going, such as live services or tickets that are not done, and how many there are. */
const Going = Schema.Struct({ going: Schema.Int, all: Schema.Int });

/** What an account comes to, for staff. */
export const CustomerTotals = Schema.Struct({
  /** Each standing once, in its order, with how many invoices and what they were issued for. */
  invoices: Schema.Array(Schema.Struct({ standing: InvoiceStanding, count: Schema.Int, sum: Money })),
  /** Money that came in, went back and was kept by providers. A payment that was struck is in none of them. */
  received: Money,
  refunded: Money,
  fees: Money,
  net: Money,
  services: Going,
  domains: Going,
  quotes: Going,
  tickets: Going,
  /** Whole months since the account was opened. */
  months: Schema.Int,
});
export type CustomerTotals = typeof CustomerTotals.Type;

/** A line in the list of customers. */
export const CustomerEntry = Schema.Struct({
  id: CustomerId,
  name: Schema.String,
  company: Schema.String,
  email: Email,
  country: Schema.NullOr(CountryCode),
  group: Schema.NullOr(GroupName),
  status: CustomerStatus,
  /** How many services run. */
  services: Schema.Int,
  createdAt: Schema.DateTimeUtc,
});

/** What staff need to know of a customer to whom they write an invoice, a quote or a ticket. */
export const CustomerCard = Schema.Struct({
  ...CustomerName.fields,
  company: Schema.String,
  email: Email,
  currency: Currency,
  language: Language,
});
export type CustomerCard = typeof CustomerCard.Type;

export const CustomerFilter = Schema.Struct({
  /** Part of a name, a company or an address. */
  search: Schema.optionalKey(OptionalLine),
  status: Schema.optionalKey(CustomerStatus),
  groupId: Schema.optionalKey(CustomerGroupId),
  before: Schema.optionalKey(CustomerId),
});
export type CustomerFilter = typeof CustomerFilter.Type;

export const ContactInput = Schema.Struct({
  name: Line,
  email: Email,
  phone: Schema.NullOr(Phone),
  language: Language,
  /** The contact gets a link to choose a password. */
  canSignIn: Schema.Boolean,
  permissions: Schema.Array(ContactPermission),
  /** The kinds of mail copied to the contact. */
  copies: Schema.Array(ContactMailKind),
});
export type ContactInput = typeof ContactInput.Type;

export const ContactView = Schema.Struct({
  ...ContactInput.fields,
  id: ContactId,
  hasTotp: Schema.Boolean,
  lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
});

export const GroupInput = Schema.Struct({
  name: Line,
  /** By which staff recognise its customers. */
  hue: Schema.NullOr(Hue),
  /** Is taken off everything that its customers order and renew. */
  discount: Share,
  /** What holds for all customers in the group, whatever their own account says. */
  overdueExempt: Schema.Boolean,
  separateInvoices: Schema.Boolean,
  separateLines: Schema.Boolean,
});
export type GroupInput = typeof GroupInput.Type;

export const GroupView = Schema.Struct({ ...GroupInput.fields, id: CustomerGroupId });
