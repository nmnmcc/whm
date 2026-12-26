/** The accounts of customers: what they say about themselves, what staff note, and who else may use them. */
import { Array, Schema, SchemaIssue, Struct } from "effect";

import { Address, addressIn, Whereabouts } from "./Address.ts";
import { Amount } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Cart } from "./Cart.ts";
import { Closure } from "./Closing.ts";
import { OpenRequest, PermissionGrant, Rights, RightsForm } from "./ContactRights.ts";
import { FirstKey } from "./Credentials.ts";
import { Answers, FilledField } from "./CustomFields.ts";
import { Receiving } from "./Electronic.ts";
import { ContactId, CustomerGroupId, CustomerId, ProductId, UserId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { GatewayName } from "./Modules.ts";
import { Currency, Money } from "./Money.ts";
import { ordering } from "./Page.ts";
import { Phone, reachable } from "./Phone.ts";
import { Share } from "./Rate.ts";
import { CustomerName, GroupName } from "./Reference.ts";
import { some } from "./Several.ts";
import { TaxIdState } from "./TaxId.ts";
import { GroupTerm, GroupTerms, Terms } from "./Terms.ts";
import { CountryCode, CurrencyCode, Email, HostName, Line, OptionalCode, OptionalLine, ZoneName } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import {
  AccountMailKind,
  ContactPermission,
  ContactState,
  CustomerStatus,
  Hue,
  LockableField,
  NamedSet,
  NewsChoice,
  type ProfileField,
} from "./Vocabulary.ts";

const profile = {
  /** The whole name, written as its bearer writes it. */
  name: Line,
  company: OptionalLine,
  address: Schema.NullOr(Whereabouts),
  phone: Schema.NullOr(Phone),
  taxId: OptionalCode,
  language: Language,
  /** Where the customer lives, if that is not where the operator does. */
  timeZone: Schema.NullOr(ZoneName),
  /** How many mails with news and offers are welcome. */
  marketing: NewsChoice,
};

/** What a customer says about themselves. */
export const Profile = reachable(Schema.Struct(profile));
export type Profile = typeof Profile.Type;

type Told = Pick<Profile, LockableField>;

/** Whether something is known of a customer. */
export const isTold = (told: Told, field: LockableField): boolean =>
  field === "address" ? addressIn(told.address) !== null : told[field] !== null && told[field] !== "";

/** Whether nothing is missing that has to be filled in. */
export const isComplete = (told: Told, required: ReadonlyArray<ProfileField>): boolean =>
  Array.every(required, (field) => isTold(told, field));

/** The answers to the custom fields of customers that a form asks. Those that it does not ask stay as they are. */
const answers = { answers: Schema.optionalKey(Answers) };

/** What customers change of what they say about themselves, and how their invoices arrive. */
export const ProfileChange = reachable(Schema.Struct({ ...profile, ...answers, receiving: Receiving }));
export type ProfileChange = typeof ProfileChange.Type;

const opening = {
  ...profile,
  /** At least the country, which decides about the taxes. */
  address: Whereabouts,
  ...answers,
  currency: CurrencyCode,
};

/** What someone says who is signed in already and opens another account, which begins with their address. */
export const AccountOpening = reachable(Schema.Struct(opening));
export type AccountOpening = typeof AccountOpening.Type;

/** What they are about to order, which has to be something where an account comes with an order. */
const intent = { cart: Schema.optionalKey(Cart) };

/** What someone says to become a customer, once they have shown with a code that an address is theirs. */
export const Registration = reachable(Schema.Struct({ ...opening, ...intent, key: FirstKey }));
export type Registration = typeof Registration.Type;

/** The same for whoever has come back from another service, with which they sign in from then on. */
export const RegistrationElsewhere = reachable(Schema.Struct({ ...opening, ...intent }));
export type RegistrationElsewhere = typeof RegistrationElsewhere.Type;

/** The same with an address that they have not shown to be theirs here. */
export const Introduction = reachable(Schema.Struct({ ...opening, ...intent, email: Email }));
export type Introduction = typeof Introduction.Type;

/**
 * What of it goes along with a first order, whose cart is in the order. They choose no password: until they set one up,
 * they sign in with a code from a mail, or with the service from which they have come.
 */
export const FirstAccount = reachable(Schema.Struct({ ...opening, email: Email }));
export type FirstAccount = typeof FirstAccount.Type;

/**
 * An account that staff make. Whoever has the address owns it, and gets a link to
 * choose a password if they have none.
 */
export const NewCustomer = reachable(Schema.Struct({ ...profile, ...answers, email: Email, currency: CurrencyCode }));
export type NewCustomer = typeof NewCustomer.Type;

/** What staff write down about a customer, apart from custom fields. */
export const CustomerFacts = Schema.Struct({
  ...profile,
  currency: CurrencyCode,
  groupId: Schema.NullOr(CustomerGroupId),
  /** What is proposed first for paying, unless an order has asked for something else. */
  gateway: Schema.NullOr(GatewayName),
  /** Whether a program of the operator may have links that sign in here. */
  entryLinks: Schema.Boolean,
  receiving: Receiving,
});
export type CustomerFacts = typeof CustomerFacts.Type;

/** What staff change of that. What is left out stays as it is. */
export const CustomerEdit = reachable(
  Schema.Struct({ ...Struct.map(CustomerFacts.fields, Schema.optionalKey), ...answers }),
);
export type CustomerEdit = typeof CustomerEdit.Type;

/** The account as its customer sees it. */
export const AccountView = Schema.Struct({
  ...profile,
  /** The lines of the address in the order of its country, as on a letter. */
  postal: Schema.Array(Schema.String),
  /** What only staff can change, as it is known. */
  locked: Schema.Array(LockableField),
  taxIdState: Schema.NullOr(TaxIdState),
  /** Where everything about the account is sent. */
  email: Email,
  currency: CurrencyCode,
  credit: Amount,
  /** Whether a program of the operator may have links that sign in here, or nothing if there are no such links. */
  entryLinks: Schema.NullOr(Schema.Boolean),
  receiving: Receiving,
  /** The name of whoever owns the account. */
  owner: Schema.String,
  /** The name of the contact whom invoices are written to, if that is not the customer. */
  payer: Schema.NullOr(Schema.String),
  /** How many people get into the account, its owner among them. */
  members: Schema.Int,
  createdAt: Schema.DateTimeUtc,
  /** The custom fields that customers see, with what they have filled in. */
  fields: Schema.Array(FilledField),
});

/** The account as staff see it. */
export const CustomerView = Schema.Struct({
  ...CustomerFacts.fields,
  /** The group that they are in, with what is agreed with all of it. */
  group: Schema.NullOr(Schema.Struct({ ...GroupName.fields, ...GroupTerms.fields })),
  /** What is agreed with them apart from all others. */
  terms: Terms,
  /** Every custom field of customers, with what is kept of it. */
  fields: Schema.Array(FilledField),
  /** Where everything about the account is sent. */
  email: Email,
  id: CustomerId,
  /** The lines of the address in the order of its country, as on a letter. */
  postal: Schema.Array(Schema.String),
  status: CustomerStatus,
  /** When the account is to close or has closed, if it is. */
  closing: Schema.NullOr(Closure),
  /** For whoever may see billing. */
  money: Schema.optionalKey(
    Schema.Struct({
      credit: Money,
      /** What is still to be paid for the invoices that were issued. */
      unpaid: Money,
      /** What of that should have been paid by now. */
      overdue: Money,
    }),
  ),
  owner: Schema.Struct({
    id: UserId,
    name: Schema.String,
    email: Email,
    /** Whether they show more than the password to sign in. */
    isTwoStep: Schema.Boolean,
  }),
  /** To whom invoices are written, if that is not the customer. */
  payer: Schema.NullOr(Schema.Struct({ id: ContactId, name: Schema.String })),
  /** The kinds of mail that the customer does not want at the address of the account. */
  unwanted: Schema.Array(AccountMailKind),
  /** Nothing if nobody is asked about such a number. */
  taxIdState: Schema.NullOr(TaxIdState),
  createdAt: Schema.DateTimeUtc,
  /** When the owner or a contact last came in. */
  lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
});

/** How staff count invoices: an unpaid one is open until its day is over, and overdue after. */
export const InvoiceStanding = Schema.Literals(["paid", "open", "overdue", "draft", "cancelled", "refunded"]);
export type InvoiceStanding = typeof InvoiceStanding.Type;

/** How many records of a kind are still going, such as live services or tickets that are not done, and how many there are. */
const Going = Schema.Struct({ going: Schema.Int, all: Schema.Int });

/** The money of an account. */
const MoneyTotals = Schema.Struct({
  /** Each standing once, in its order, with how many invoices and what they were issued for. */
  invoices: Schema.Array(Schema.Struct({ standing: InvoiceStanding, count: Schema.Int, sum: Money })),
  /** Money that came in, went back and was kept by providers. A payment that was struck is in none of them. */
  received: Money,
  refunded: Money,
  fees: Money,
  net: Money,
  quotes: Going,
});

/** What an account comes to, for staff, as far as whoever asks may see it. */
export const CustomerTotals = Schema.Struct({
  /** For whoever may see billing. */
  money: Schema.optionalKey(MoneyTotals),
  /** For whoever may see services. */
  services: Schema.optionalKey(Going),
  domains: Schema.optionalKey(Going),
  /** For whoever may see tickets, and of those that they see. */
  tickets: Schema.optionalKey(Going),
  /** Whole months since the account was opened. */
  months: Schema.Int,
});
export type CustomerTotals = typeof CustomerTotals.Type;

export const AccountErasure = Schema.Struct({
  /** The name of the account as it stands there, so that a wrong ID erases nobody. */
  name: Line,
  /** Whether people who can get into no other account are erased too. */
  withUsers: Schema.Boolean,
});
export type AccountErasure = typeof AccountErasure.Type;

/** Of which products a customer has services that run, and how many. Add-ons and what is no product are left out. */
export const HeldProducts = Schema.Array(Schema.Struct({ name: TranslatedLine, count: Schema.Int }));

/** A line in the list of customers. */
export const CustomerEntry = Schema.Struct({
  id: CustomerId,
  name: Schema.String,
  company: Schema.String,
  email: Email,
  country: Schema.NullOr(CountryCode),
  group: Schema.NullOr(GroupName),
  status: CustomerStatus,
  /** For whoever may see billing. */
  debt: Schema.optionalKey(
    Schema.Struct({
      /** What is still to be paid for the invoices that were issued. */
      owed: Money,
      /** The day until which the first of it should have been paid, once that is over. */
      overdueSince: Schema.NullOr(CalendarDate),
    }),
  ),
  /** For whoever may see services. */
  holdings: Schema.optionalKey(
    Schema.Struct({
      products: HeldProducts,
      /** The next day on which one of their services or domains costs something again. */
      nextDue: Schema.NullOr(CalendarDate),
    }),
  ),
  createdAt: Schema.DateTimeUtc,
  /** When the owner or a contact last came in. */
  lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
});

/**
 * What the list of customers can be narrowed down to besides: countries where some of them are, and products of which
 * some have a service that runs, for whoever may see services.
 */
export const CustomerChoices = Schema.Struct({
  countries: Schema.Array(CountryCode),
  products: Schema.Array(Schema.Struct({ id: ProductId, name: TranslatedLine })),
});

/** The group into which staff put several customers at once, or none. */
export const Regrouping = Schema.Struct({
  groupId: Schema.NullOr(CustomerGroupId),
  /** Whether what they lose with their former group is agreed with each of them from then on. */
  keepsTerms: Schema.Boolean,
});

/** What another group would change for a customer. */
export const Regrouped = Schema.Struct({
  id: CustomerId,
  /** What they pay in a month for all services and domains that renew. */
  before: Money,
  /** The same with the discount of the other group. */
  after: Money,
  /** What holds for them only because of the group that they are in. */
  lost: Schema.Array(GroupTerm),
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

const someDays = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3650 }));

/** What the list of customers can be put in order by. Without a wish those come first who signed in last. */
export const CustomerOrder = ordering({
  traits: { name: "text", nextDue: "number", lastSignIn: "number", owed: "number" },
  usual: { by: "lastSignIn", isDescending: true },
});

/** What the list and the numbers above it are narrowed down to together. */
const described = {
  /** Parts of a name, a company, an address, a phone or tax number, a domain or what a service is called on its server. */
  search: Schema.optionalKey(OptionalLine),
  groupId: Schema.optionalKey(CustomerGroupId),
  country: Schema.optionalKey(CountryCode),
  /** Those with a service of the product that runs. */
  productId: Schema.optionalKey(ProductId),
  /** Those with a service or a domain that costs something again within so many days. */
  dueWithin: Schema.optionalKey(someDays),
  /** Those with a domain that is not renewed by itself. */
  renewal: Schema.optionalKey(Schema.Literal("off")),
};

/** Nobody is found by what whoever asks may not see: what is owed by those who see no billing, or services and domains. */
export const CustomerFilter = Schema.Struct({
  ...described,
  /** `open` stands for all that are not closed. */
  status: Schema.optionalKey(Schema.Literals([...CustomerStatus.literals, "open"])),
  /** Those who have something to pay, or only those who should have paid by now. */
  owing: Schema.optionalKey(Schema.Literals(["any", "overdue"])),
  /** Those who became customers within so many days. */
  joinedWithin: Schema.optionalKey(someDays),
  ...CustomerOrder.fields,
});
export type CustomerFilter = typeof CustomerFilter.Type;

/** Which customers a file is about: those whom staff have chosen, or all that match. */
export const CustomersInFile = Schema.Struct({
  ...Struct.omit(CustomerFilter.fields, ["before", "order"]),
  customers: Schema.optionalKey(some(CustomerId)),
});
export type CustomersInFile = typeof CustomersInFile.Type;

/** Which customers are counted. */
export const CustomerCountsFilter = Schema.Struct(described);
export type CustomerCountsFilter = typeof CustomerCountsFilter.Type;

/** For so many days staff call somebody a new customer. */
export const newFor = 30;

/** How many customers match in each part of the list, whichever of them is shown. */
export const CustomerCounts = Schema.Struct({
  all: Schema.Int,
  /** Those who should have paid something by now, for whoever may see billing. */
  overdue: Schema.optionalKey(Schema.Int),
  /** Those who became customers within the last 30 days. */
  recent: Schema.Int,
  inactive: Schema.Int,
  closed: Schema.Int,
  /** Pairs of accounts that may belong to the same customer, and of which one matches. */
  duplicates: Schema.Int,
});
export type CustomerCounts = typeof CustomerCounts.Type;

/** The customers who were there in the last quarter of an hour. */
export const OnlineCustomers = Schema.Struct({
  count: Schema.Int,
  /** The last of them, by when they were there. */
  latest: Schema.Array(Schema.Struct({ customer: CustomerName, seenAt: Schema.DateTimeUtc })),
});
export type OnlineCustomers = typeof OnlineCustomers.Type;

const details = {
  name: Line,
  company: OptionalLine,
  email: Email,
  phone: Schema.NullOr(Phone),
  address: Schema.NullOr(Address),
  taxId: OptionalCode,
  language: Language,
  /** The kinds of mail copied to the contact. */
  copies: Schema.Array(AccountMailKind),
};

/** What is on record about a contact besides what they may do, as the customer says it. */
export const ContactDetails = reachable(
  Schema.Struct({
    ...details,
    /** Whether invoices are written to the contact instead of the customer. For that they need an address. */
    isPayer: Schema.Boolean,
  }).check(
    Schema.makeFilter(
      ({ address, isPayer }) =>
        !isPayer || address !== null || { path: ["address"], issue: new SchemaIssue.MissingKey(undefined) },
      { expected: "an address", problem: { _tag: "Missing" } },
    ),
  ),
);
export type ContactDetails = typeof ContactDetails.Type;

/** Somebody besides the owner, who signs in with the rights that they are given, or only gets copies of mails. */
const contact = {
  ...details,
  /** Whoever is invited may say it themselves when they come. */
  name: Schema.NullOr(Line),
  /** What they may do once they have followed the invitation. Without any they get none. */
  rights: Schema.NullOr(Rights),
};

/** Nobody else is asked for the name of someone who does not come, and none is missing where invoices are written to them. */
const named = Schema.makeFilter(
  ({ address, name, rights }: Pick<ContactInput, "address" | "name" | "rights">) =>
    name !== null ||
    (rights !== null && address === null) || { path: ["name"], issue: new SchemaIssue.MissingKey(undefined) },
  { expected: "a name", problem: { _tag: "Missing" } },
);

export const ContactInput = reachable(Schema.Struct(contact).check(named));
export type ContactInput = Schema.Struct.Type<typeof contact>;

/** The same as a form asks for it. */
export const ContactForm = reachable(Schema.Struct({ ...contact, rights: Schema.NullOr(RightsForm) }).check(named));

/** What is said of somebody who is invited. The rest they say themselves. */
export const Invitation = Schema.Struct({
  email: Email,
  /** In which the invitation is written. */
  language: Language,
  rights: Rights,
});
export type Invitation = typeof Invitation.Type;

/** What is asked of whoever invites somebody. */
export const InviteForm = Schema.Struct({ email: Email, rights: RightsForm });

/** What a contact is called: by their address as long as nobody has said a name. */
export const contactName = ({ email, name }: { readonly email: string; readonly name: string | null }): string =>
  name ?? email;

export const ContactView = Schema.Struct({
  ...contact,
  id: ContactId,
  state: ContactState,
  /** Whether invoices are written to the contact instead of the customer. */
  isPayer: Schema.Boolean,
  /** Whether they show more than the password to sign in. */
  isTwoStep: Schema.Boolean,
  /** When they were added, and when they followed the invitation. */
  createdAt: Schema.DateTimeUtc,
  joinedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** When the contact last came into this account. */
  lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type ContactView = typeof ContactView.Type;

/** Whether whoever asks may change a contact, or remove them: nobody has a say about more than they may do and read themselves. */
const isChangeable = Schema.Boolean;

/**
 * What whoever asks can give others: everything for the owner, and for a member what they may do for good. What they
 * were let do for a while is not among it.
 */
const held = Schema.Array(ContactPermission);

/** Who gets into an account, for whoever says who does. */
export const Members = Schema.Struct({
  owner: Schema.Struct({
    name: Schema.String,
    email: Email,
    isTwoStep: Schema.Boolean,
    lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
  }),
  /** Those who were let in, by their names. */
  others: Schema.Array(
    Schema.Struct({
      ...ContactView.fields,
      rights: Rights,
      isChangeable,
      /** What they may do besides that for a while. */
      grants: Schema.Array(PermissionGrant),
      /** What they ask for, as long as it waits for an answer. Only who can answer it is told, as it says why. */
      request: Schema.NullOr(
        Schema.Struct({
          ...OpenRequest.fields,
          /** Whether whoever asks can allow it: they have for good all that it asks for. */
          isAllowable: Schema.Boolean,
        }),
      ),
    }),
  ),
  held,
  /** The domains by which a website can be named that somebody gets to, those with a running service or domain first. */
  websites: Schema.Array(HostName),
});
export type Members = typeof Members.Type;

/** Who gets the mails of an account. Those about how somebody signs in go to that person alone. */
export const Recipients = Schema.Struct({
  /** Its own address. */
  account: Schema.Struct({
    name: Schema.String,
    email: Email,
    /** The kinds of mail that go there. */
    copies: Schema.Array(AccountMailKind),
    /** Those of them that cannot go only to others, as nobody else gets them or the operator leaves no choice. */
    kept: Schema.Array(AccountMailKind),
  }),
  contacts: Schema.Array(Schema.Struct({ ...ContactView.fields, isChangeable })),
  held,
});
export type Recipients = typeof Recipients.Type;

/** The contact to whom invoices are written from now on, or nobody if it is the customer again. */
export const PayerChoice = Schema.Struct({ contactId: Schema.NullOr(ContactId) });

/** Whether the mails of a kind go to somebody. */
export const MailChoice = Schema.Struct({ kind: AccountMailKind, isWanted: Schema.Boolean });
export type MailChoice = typeof MailChoice.Type;

/** The kinds that are chosen after one of them was. */
export const chosenKinds = (
  before: ReadonlyArray<AccountMailKind>,
  { isWanted, kind }: MailChoice,
): ReadonlyArray<AccountMailKind> =>
  Array.filter(AccountMailKind.literals, (each) => (each === kind ? isWanted : Array.contains(before, each)));

/**
 * The kinds of mail that go to the address of an account: those that are wanted there, and what nobody else gets, so that
 * nothing is lost. The news of the network are the only ones that nobody has to get.
 */
export const kindsOfAccount = (
  wanted: ReadonlyArray<AccountMailKind>,
  others: ReadonlyArray<{ readonly copies: ReadonlyArray<AccountMailKind> }>,
): ReadonlyArray<AccountMailKind> =>
  Array.filter(
    AccountMailKind.literals,
    (kind) =>
      Array.contains(wanted, kind) ||
      (kind !== "network" && !Array.some(others, ({ copies }) => Array.contains(copies, kind))),
  );

/** For how many days an account is offered to somebody at most. */
export const longestOffer = 30;

/** To which member the owner offers the account, with which permissions they stay themselves, and the last day to accept. */
export const HandoverOffer = Schema.Struct({ contactId: ContactId, role: NamedSet, until: CalendarDate });
export type HandoverOffer = typeof HandoverOffer.Type;

/** Whom the owner can offer the account, and what follows once somebody accepts. */
export const HandoverView = Schema.Struct({
  /** The name of whoever owns it. */
  owner: Schema.String,
  members: Schema.Array(
    Schema.Struct({
      id: ContactId,
      name: Schema.String,
      email: Email,
      isTwoStep: Schema.Boolean,
      /** Whether they sign in with this address too, so that the mails go there. With which one else is not said. */
      isReachedThere: Schema.Boolean,
    }),
  ),
  /** Whether the mails about the account go to the address of its owner, and so to that of the next one. */
  movesMails: Schema.Boolean,
  /** The payment methods that are deleted, as they are those of the owner until then. */
  payMethods: Schema.Array(Schema.String),
  /** The unpaid invoices, which stay written to whom they are. */
  unpaid: Schema.Array(Schema.Struct({ number: Schema.String, buyer: Schema.String })),
  /** What is offered now, if anything is. */
  offer: Schema.NullOr(HandoverOffer),
});
export type HandoverView = typeof HandoverView.Type;

/** A contact as staff see it, with the person who signs in. */
export const StaffContactView = Schema.Struct({ ...ContactView.fields, userId: Schema.NullOr(UserId) });

export const GroupInput = Schema.Struct({
  name: Line,
  /** By which staff recognise its customers. */
  hue: Schema.NullOr(Hue),
  /** Is taken off everything that its customers order and renew. */
  discount: Share,
  /** What holds for all customers in the group, whatever their own account says. */
  ...GroupTerms.fields,
});
export type GroupInput = typeof GroupInput.Type;

export const GroupView = Schema.Struct({ ...GroupInput.fields, id: CustomerGroupId });
