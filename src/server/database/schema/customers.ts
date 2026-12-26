/** Customers, the people who sign in for them, and what is on record about them. */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { Schema } from "effect";

import { Activity } from "#domain/Activity";
import { Address, Whereabouts } from "#domain/Address";
import * as Amount from "#domain/Amount";
import { Scope } from "#domain/Applications";
import { Closure } from "#domain/Closing";
import { KeptRequest, PermissionGrant, Rights } from "#domain/ContactRights";
import { Receiving, receivesAsUsual } from "#domain/Electronic";
import { NetworkNews, usualNews } from "#domain/Following";
import type {
  ActivityId,
  AdminId,
  ApiKeyId,
  ApplicationId,
  ContactId,
  CustomerGroupId,
  CustomerId,
  CustomerNoteId,
  EmailLogId,
  FormerPasswordId,
  ErrandId,
  IdentityProviderId,
  LetInId,
  MailAccountId,
  MailId,
  MergerId,
  PasskeyId,
  PayMethodId,
  ProjectId,
  RoleId,
  SessionId,
  TaxIdCheckId,
  TicketId,
  TemplateId,
  TicketReplyId,
  UserId,
} from "#domain/Ids";
import { Names } from "#domain/Job";
import type { Language } from "#domain/Language";
import { AccountMatter } from "#domain/Matter";
import { Message, type MessageName } from "#domain/Message";
import type { AuthorityName, GatewayName } from "#domain/Modules";
import type { PasskeyAlgorithm } from "#domain/Passkeys";
import type { Month } from "#domain/Payments";
import { PayoutAccount } from "#domain/Payouts";
import type { Phone } from "#domain/Phone";
import type { Device } from "#domain/Sessions";
import type { StatementRhythm } from "#domain/Statements";
import type { CurrencyCode, Email, Slug } from "#domain/Text";
import {
  AccountMailKind,
  ActorKind,
  CustomerStatus,
  type MailKind,
  NamedSet,
  type NewsChoice,
  ProviderKind,
  SignInNotice,
  SignInStage,
  SignInWay,
  CodePurpose,
  TokenPurpose,
} from "#domain/Vocabulary";

import type { Placed } from "../../Places.ts";
import { bytes, day, id, instant, json, occasion } from "../columns.ts";
import { searchable } from "../Search.ts";
import { currencies, customerGroups } from "./catalog.ts";
import { gateways } from "./drivers.ts";
import { admins, apiKeys, mailTemplates, roles } from "./system.ts";

export const actorKind = pgEnum("actor_kind", ActorKind.literals);
/** An account that was erased keeps what the books need of it, and nothing of its customer. */
export const customerStatus = pgEnum("customer_status", [...CustomerStatus.literals, "erased"]);
export const signInStage = pgEnum("sign_in_stage", SignInStage.literals);
export const codePurpose = pgEnum("code_purpose", CodePurpose.literals);
export const signInWay = pgEnum("sign_in_way", SignInWay.literals);
export const tokenPurpose = pgEnum("token_purpose", TokenPurpose.literals);
export const namedSet = pgEnum("named_set", NamedSet.literals);
export const providerKind = pgEnum("provider_kind", ProviderKind.literals);

/** Someone who signs in to accounts: to their own, and to those whose owners let them in. */
export const users = snakeCase.table(
  "users",
  {
    id: id<UserId>(),
    email: text().$type<Email>().notNull(),
    name: text().notNull(),
    /** In which they read the pages, and the mails that are for them alone. */
    language: text().$type<Language>().notNull(),
    /** Without one they have still to choose it, or do without. */
    passwordHash: text(),
    passwordSince: instant(),
    totpSecret: bytes(),
    totpSince: instant(),
    /** Whether they get in with a code from a mail. Who has nothing else does in any case. */
    mailCodes: boolean().notNull().default(true),
    /** What they have mails about that concerns how they sign in. */
    signInNotices: json(Schema.Array(SignInNotice)).notNull().default(SignInNotice.literals),
    /** When their second steps are taken away, as staff have seen to that. */
    secondStepsEndAt: instant(),
    /** When they showed that the address is theirs. */
    verifiedAt: instant(),
    /** What they say on the phone to show who they are. It is sealed, as they see it in their account. */
    phonePin: bytes(),
    /**
     * Since when a browser has to have been used to count as theirs. Whoever was signed out everywhere is a stranger
     * to every browser from then on, as somebody else may have been in one of them.
     */
    knownSince: instant(),
    lastLoginAt: instant(),
    lastLoginIp: text().notNull().default(""),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    unique("users_email_taken").on(t.email),
    check("users_email_lower", sql`${t.email} = lower(${t.email})`),
    check("users_password", sql`(${t.passwordHash} is null) = (${t.passwordSince} is null)`),
    /** Whoever reads the mails at an address that nobody has proven yet can always get in with one. */
    check("users_mail_codes", sql`${t.mailCodes} or ${t.verifiedAt} is not null`),
    check("users_totp", sql`(${t.totpSecret} is null) = (${t.totpSince} is null)`),
  ],
);

/**
 * The account that everything bought belongs to. All of its money is in one
 * currency, which is fixed once anything was bought. Its credit is the sum of
 * its credit entries, kept by the database.
 */
export const customers = snakeCase.table(
  "customers",
  {
    id: id<CustomerId>(),
    /** May do everything in it. There is always one, who cannot be deleted for that, until the account is erased. */
    ownerId: uuid()
      .$type<UserId>()
      .references(() => users.id),
    groupId: uuid()
      .$type<CustomerGroupId>()
      .references(() => customerGroups.id, { onDelete: "set null" }),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code),
    status: customerStatus().notNull().default("active"),
    /** When it closes or has closed. Until that day somebody can still think better of it. */
    closing: json(Closure),
    /** Where everything about the account is sent. Its owner may sign in with another address. */
    email: text().$type<Email>(),
    /** The whole name, written as its bearer writes it. */
    name: text().notNull(),
    company: text().notNull().default(""),
    address: json(Whereabouts).$type<Placed<Whereabouts>>(),
    phone: text().$type<Phone>(),
    taxId: text().notNull().default(""),
    /** The number that an authority has confirmed last, without spaces. It counts only as long as `taxId` is that number. */
    confirmedTaxId: text(),
    language: text().$type<Language>().notNull(),
    /** Where the customer lives, if that is not where the operator does. */
    timeZone: text(),
    credit: bigint({ mode: "number" }).$type<Amount.Amount>().notNull().default(Amount.zero),
    taxExempt: boolean().notNull().default(false),
    lateFeeExempt: boolean().notNull().default(false),
    /** Never suspended or ended for not paying. */
    overdueExempt: boolean().notNull().default(false),
    /** Whether each service and each domain is renewed with an invoice of its own. */
    separateInvoices: boolean().notNull().default(false),
    /** Reminded before an invoice is due, and not told of it afterwards. */
    noticeExempt: boolean().notNull().default(false),
    /** Whether new invoices take what they can from the credit. Nothing if it is as the operator has set it. */
    appliesCredit: boolean(),
    /** The bank account to which money went last, or was to go, that the customer wanted to have. */
    payoutAccount: json(PayoutAccount),
    /** Pays by hand, even if there is a payment method that could be charged. */
    chargeExempt: boolean().notNull().default(false),
    /** The most that is charged by itself for one invoice. The customer pays more than that by hand. */
    chargeLimit: bigint({ mode: "number" }).$type<typeof Amount.Positive.Type>(),
    /** How many days before an invoice is charged its customer is told of that, if they want it. */
    chargeNoticeDays: integer(),
    /** Whether the next payment method is charged on the same day if one is declined. */
    chargesNext: boolean().notNull().default(true),
    /** How often a statement of the account is sent by itself. */
    statementEvery: text().$type<StatementRhythm>(),
    /** The last day that is behind the customer: of the last statement, or of what was over before they wanted any. */
    statementUntil: day(),
    /** Never marked as inactive by itself. */
    staysActive: boolean().notNull().default(false),
    /** What is proposed first for paying, unless an order has asked for something else. */
    gateway: text()
      .$type<GatewayName>()
      .references(() => gateways.name),
    /**
     * The contact to whom invoices are written, if that is not the customer. Such a contact does not go before the
     * account says that they are written to the customer again.
     */
    payerId: uuid()
      .$type<ContactId>()
      .references((): AnyPgColumn => contacts.id),
    /** The kinds of mail that go to the address of the account, as far as the operator lets customers choose. */
    mailKinds: json(Schema.Array(AccountMailKind)).notNull().default(AccountMailKind.literals),
    /** Of what it hears about the network. */
    networkNews: json(Schema.Array(NetworkNews)).notNull().default(usualNews),
    /** Whether the operator's programs may have links that sign in here. */
    entryLinks: boolean().notNull().default(true),
    separateLines: boolean().notNull().default(false),
    /** What it receives of its documents besides the PDF, and what electronic ones name. */
    receiving: json(Receiving).notNull().default(receivesAsUsual),
    marketing: text().$type<NewsChoice>().notNull().default("none"),
    /** The last day on which news or an offer were ordered. Whoever wants one mail in a quarter gets none until the next. */
    newsOn: day(),
    /** When its owner or a contact last came in. */
    lastLoginAt: instant(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index("customers_searchable").using("gin", sql`${searchable.customer(t)} gin_trgm_ops`),
    index().on(t.ownerId),
    index().on(t.email),
    index().on(t.groupId),
    index().on(t.payerId),
    check("customers_email_lower", sql`${t.email} = lower(${t.email})`),
    check("customers_credit_covers", sql`${t.credit} >= 0`),
    check("customers_charge_limit", sql`${t.chargeLimit} > 0`),
    check("customers_charge_notice", sql`${t.chargeNoticeDays} > 0`),
    check("customers_statement", sql`(${t.statementEvery} is null) = (${t.statementUntil} is null)`),
    check("customers_closed", sql`${t.status} <> 'closed' or ${t.closing} is not null`),
    // What the books refer to stays, and nothing that tells who the customer was.
    check(
      "customers_erased",
      sql`(${t.status} = 'erased') = (${t.ownerId} is null) and (${t.status} = 'erased') = (${t.email} is null)
        and (${t.status} = 'erased') = (${t.name} = '')
        and (${t.status} <> 'erased' or ${t.company} = '' and ${t.address} is null and ${t.closing} is null
          and ${t.phone} is null and ${t.taxId} = '' and ${t.confirmedTaxId} is null and ${t.timeZone} is null
          and ${t.payerId} is null and ${t.gateway} is null and ${t.marketing} = 'none' and ${t.newsOn} is null and ${t.lastLoginAt} is null
          and ${t.receiving} ->> 'leitwegId' is null and ${t.receiving} ->> 'reference' = ''
          and ${t.receiving} ->> 'peppolId' is null)`,
    ),
  ],
);

/** What staff note about a customer for each other. */
export const customerNotes = snakeCase.table(
  "customer_notes",
  {
    id: id<CustomerNoteId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** Who wrote it, if it was somebody who is still there. */
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    text: text().notNull(),
    /** It is shown wherever the customer is. */
    sticky: boolean().notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    editedAt: instant(),
  },
  (t) => [index().on(t.customerId, t.id), index().on(t.adminId)],
);

/**
 * Another account that has become part of this one, and can still be split off again. The other one is no more, and what
 * its row said is kept here. As soon as that cannot be taken back any more, there is no merger either.
 */
export const mergers = snakeCase.table(
  "mergers",
  {
    id: id<MergerId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id),
    formerId: uuid().$type<CustomerId>().notNull(),
    /** Whose the other account was. Without them nobody could have it again, so who goes makes the merger final first. */
    ownerId: uuid()
      .$type<UserId>()
      .notNull()
      .references(() => users.id),
    /** The row of the other account, as the database writes it. */
    former: json(Schema.Struct({ name: Schema.String, email: Schema.String })).notNull(),
    /** The last day on which they can be split. */
    until: day().notNull(),
    /** The fewest mails with news that somebody has chosen since, which the other account does not exceed after a split either. */
    news: text().$type<NewsChoice>(),
  },
  // An account that takes in another one, or goes itself, does so after the last merger is final.
  (t) => [
    unique("mergers_customer_once").on(t.customerId),
    unique("mergers_former_once").on(t.formerId),
    index().on(t.ownerId),
  ],
);

/**
 * The number of an account that has become part of this one, also once nobody can split them any more. The mails that went
 * to it still name it.
 */
export const formerAccounts = snakeCase.table(
  "former_accounts",
  {
    id: uuid().$type<CustomerId>().primaryKey(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
  },
  (t) => [index().on(t.customerId)],
);

/** Where a record was when two accounts became one. */
export const mergedRecordKind = pgEnum("merged_record_kind", [
  /** It was in the account that remains already. */
  "own",
  /** It came with the other one. */
  "moved",
  /** It was made for the merger, such as the access of the other owner. */
  "made",
  /** It is taken out as long as they are one, as there is room for one only. */
  "aside",
  /** Some of what it says has become something else. */
  "changed",
  /** It names records of both accounts, and did so before. */
  "between",
]);

/** The records of two accounts that have become one, and whose they were. */
export const mergerRecords = snakeCase.table(
  "merger_records",
  {
    mergerId: uuid()
      .$type<MergerId>()
      .notNull()
      .references(() => mergers.id, { onDelete: "cascade" }),
    /** The table that it is in. */
    holder: text().notNull(),
    /** What the primary key of that says, without the account. */
    key: jsonb().notNull(),
    kind: mergedRecordKind().notNull(),
    /** The whole row that is aside, or what some columns said before, as `was`, and what they `became`. */
    row: jsonb(),
  },
  (t) => [
    primaryKey({ columns: [t.mergerId, t.kind, t.holder, t.key] }),
    check("merger_records_row", sql`(${t.kind} in ('aside', 'changed')) = (${t.row} is not null)`),
  ],
);

/** Two accounts of which somebody has said that they do not belong to the same customer, whatever is alike. */
export const ignoredDuplicates = snakeCase.table(
  "ignored_duplicates",
  {
    olderId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    newerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** Who has said so, if it was somebody who is still there. */
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    ignoredAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    primaryKey({ columns: [t.olderId, t.newerId] }),
    index().on(t.newerId),
    index().on(t.adminId),
    check("ignored_duplicates_order", sql`${t.olderId} < ${t.newerId}`),
  ],
);

/** What an authority answered about the tax number of a customer. It is evidence, so a trigger keeps it as it is. */
export const taxIdChecks = snakeCase.table(
  "tax_id_checks",
  {
    id: id<TaxIdCheckId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    number: text().notNull(),
    authority: text().$type<AuthorityName>().notNull(),
    isValid: boolean().notNull(),
    name: text().notNull(),
    address: text().notNull(),
    reference: text().notNull(),
    checkedAt: instant().notNull(),
  },
  (t) => [index().on(t.customerId)],
);

/** Someone a customer lets into the account, or tells about it. */
export const contacts = snakeCase.table(
  "contacts",
  {
    id: id<ContactId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    email: text().$type<Email>().notNull(),
    /** Who has followed the invitation, which may be someone with another address. */
    userId: uuid()
      .$type<UserId>()
      .references(() => users.id),
    /** Is missing until whoever is invited comes and says it. */
    name: text(),
    company: text().notNull().default(""),
    address: json(Address).$type<Placed<Address>>(),
    phone: text().$type<Phone>(),
    taxId: text().notNull().default(""),
    language: text().$type<Language>().notNull(),
    /** What they may do once they have followed the invitation. Those without any are never invited. */
    rights: json(Rights),
    /** What they may do besides that, each for a while. What is over stays here until the next change, and counts no more. */
    grants: json(Schema.Array(PermissionGrant)).notNull().default([]),
    /** What they have asked to do besides, until somebody answers. */
    request: json(KeptRequest),
    /** The kinds of mail copied to them. */
    copies: json(Schema.Array(AccountMailKind)).notNull(),
    /** When they followed the invitation, and when they last came into this account. */
    joinedAt: instant(),
    lastLoginAt: instant(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index("contacts_searchable").using("gin", sql`${searchable.contact(t)} gin_trgm_ops`),
    unique("contacts_email_taken").on(t.customerId, t.email),
    unique("contacts_user_once").on(t.customerId, t.userId),
    index().on(t.userId),
    index().on(t.email),
    check("contacts_email_lower", sql`${t.email} = lower(${t.email})`),
    check("contacts_sign_in", sql`${t.rights} is not null or ${t.userId} is null`),
    check("contacts_joined", sql`(${t.userId} is null) = (${t.joinedAt} is null)`),
    // Only who is in the account does more there for a while, or asks for it.
    check("contacts_grants", sql`${t.userId} is not null or (${t.grants} = '[]'::jsonb and ${t.request} is null)`),
    check(
      "contacts_name",
      sql`${t.name} is not null or (${t.rights} is not null and ${t.userId} is null and ${t.address} is null)`,
    ),
    // Whoever gets to one website only gets no mails about the whole account. `isCopied` says the same.
    check(
      "contacts_copies_of_website",
      sql`${t.rights} ->> 'website' is null or ${t.copies} <@ '["product", "domain", "support"]'::jsonb`,
    ),
  ],
);

/**
 * The way into an account for a contact who has not come yet. Each has one at most, and it is gone once they came or said
 * that they do not want to. If its time is over it stays, to say so to whoever follows the link too late.
 */
export const invitations = snakeCase.table("invitations", {
  contactId: uuid()
    .$type<ContactId>()
    .primaryKey()
    .references(() => contacts.id, { onDelete: "cascade" }),
  /** Of the token in the link. */
  digest: bytes().notNull().unique(),
  /** Who has sent it, unless that was staff. It goes with them, as it stands only while they could send it. */
  inviterId: uuid()
    .$type<UserId>()
    .references(() => users.id, { onDelete: "cascade" }),
  sentAt: instant().notNull(),
  expiresAt: instant().notNull(),
  /** When somebody asked for a new one, as they came too late. */
  wantedAt: instant(),
});

/**
 * The offer of an account to one of its members, who owns it once they accept. There is one at most, and it is gone once
 * they have answered or the account has another owner. After its last day it stays until the next one, and counts no more.
 */
export const handovers = snakeCase.table("handovers", {
  customerId: uuid()
    .$type<CustomerId>()
    .primaryKey()
    .references(() => customers.id, { onDelete: "cascade" }),
  contactId: uuid()
    .$type<ContactId>()
    .notNull()
    .unique()
    .references(() => contacts.id, { onDelete: "cascade" }),
  /** With which permissions the owner until then stays. */
  role: namedSet().notNull(),
  until: day().notNull(),
});

/** A payment method kept at a gateway, of which only the gateway's token is known here. */
export const payMethods = snakeCase.table(
  "pay_methods",
  {
    id: id<PayMethodId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    gateway: text()
      .$type<GatewayName>()
      .notNull()
      .references(() => gateways.name),
    /** Who has left it here, if it is known to be somebody of the account. */
    userId: uuid()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "set null" }),
    /** Sealed for `payment`; the digest alone finds the method without revealing its token. */
    token: bytes().notNull(),
    digest: bytes().notNull(),
    /** What the gateway tells about it, such as the brand and the last digits of a card. */
    label: text().notNull(),
    /** What the customer calls it. */
    name: text().notNull().default(""),
    /** The last month in which it is valid, written `YYYY-MM`. A bank account has none. */
    expires: text().$type<Month>(),
    /** Whether its holder was told that it ends this month. */
    endingTold: boolean().notNull().default(false),
    /** Where its bills go, if not to the address of the account. */
    address: json(Address).$type<Placed<Address>>(),
    /** They are charged in this order, the lowest first. */
    position: integer().notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index("pay_methods_searchable").using("gin", sql`${searchable.payMethod(t)} gin_trgm_ops`),
    unique().on(t.customerId, t.gateway, t.digest),
    index().on(t.userId),
    check("pay_methods_expires_month", sql`${t.expires} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
  ],
);

/** A service with which customers can sign in. Its secret is sealed. */
export const identityProviders = snakeCase.table(
  "identity_providers",
  {
    id: id<IdentityProviderId>(),
    kind: providerKind().notNull(),
    name: text().notNull(),
    slug: text().$type<Slug>().notNull(),
    issuer: text(),
    clientId: text().notNull(),
    secret: bytes().notNull(),
    enabled: boolean().notNull(),
  },
  (t) => [
    unique("identity_providers_slug_taken").on(t.slug),
    check("identity_providers_issuer", sql`${t.kind} <> 'oidc' or ${t.issuer} is not null`),
  ],
);

/** An account at such a service that someone has connected to themselves. */
export const identities = snakeCase.table(
  "identities",
  {
    providerId: uuid()
      .$type<IdentityProviderId>()
      .notNull()
      .references(() => identityProviders.id, { onDelete: "cascade" }),
    /** Who the account is there: the subject that never changes, at the issuer that gave it. */
    issuer: text().notNull(),
    subject: text().notNull(),
    userId: uuid()
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The address that the service knew of, so that they can tell which account it is. */
    email: text().$type<Email>(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    lastUsedAt: instant(),
  },
  (t) => [
    primaryKey({ name: "identities_taken", columns: [t.providerId, t.issuer, t.subject] }),
    unique("identities_one_each").on(t.providerId, t.userId),
    index().on(t.userId),
  ],
);

/** Another program of the operator, such as a forum, in which people sign in with their sign-in here. */
export const applications = snakeCase.table("applications", {
  id: id<ApplicationId>(),
  name: text().notNull(),
  address: text().notNull(),
  /** Where people may be sent back to it, letter by letter. */
  returnAddresses: json(Schema.Array(Schema.String)).notNull(),
  createdAt: instant()
    .notNull()
    .default(sql`now()`),
});

/** What someone has allowed a program to learn of them. */
export const consents = snakeCase.table(
  "consents",
  {
    applicationId: uuid()
      .$type<ApplicationId>()
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    userId: uuid()
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scopes: json(Schema.Array(Scope)).notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    lastUsedAt: instant(),
  },
  (t) => [primaryKey({ columns: [t.applicationId, t.userId] }), index().on(t.userId)],
);

/** What is given to a program goes with the consent, when that is withdrawn. */
const ofConsent = (name: string, t: { readonly applicationId: AnyPgColumn; readonly userId: AnyPgColumn }) =>
  foreignKey({
    name,
    columns: [t.applicationId, t.userId],
    foreignColumns: [consents.applicationId, consents.userId],
  }).onDelete("cascade");

/**
 * What a program changes once for tokens, shortly after someone was sent back
 * to it with it. It holds what the program asked for then.
 */
export const authorizationCodes = snakeCase.table(
  "authorization_codes",
  {
    digest: bytes().primaryKey(),
    applicationId: uuid().$type<ApplicationId>().notNull(),
    userId: uuid().$type<UserId>().notNull(),
    scopes: json(Schema.Array(Scope)).notNull(),
    returnAddress: text().notNull(),
    nonce: text(),
    /** What the program will show with the code, which only it knows. */
    challenge: text(),
    expiresAt: instant().notNull(),
  },
  (t) => [ofConsent("authorization_codes_consent", t), index().on(t.expiresAt)],
);

/** With which a program asks who someone is, for a while. */
export const accessTokens = snakeCase.table(
  "access_tokens",
  {
    digest: bytes().primaryKey(),
    applicationId: uuid().$type<ApplicationId>().notNull(),
    userId: uuid().$type<UserId>().notNull(),
    scopes: json(Schema.Array(Scope)).notNull(),
    expiresAt: instant().notNull(),
  },
  (t) => [ofConsent("access_tokens_consent", t), index().on(t.expiresAt)],
);

/** A passkey of someone who signs in. Their device has the secret half of its keys. */
export const passkeys = snakeCase.table(
  "passkeys",
  {
    id: id<PasskeyId>(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
    userId: uuid()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** The name that their device knows it by. */
    credential: bytes().notNull(),
    publicKey: bytes().notNull(),
    /** The number of the algorithm in the registry of COSE. */
    algorithm: integer().$type<PasskeyAlgorithm>().notNull(),
    /** Whether its device made sure who holds it when it was made. Only then it is enough alone. */
    isVerified: boolean().notNull(),
    /** How often the device had signed when it was used last, or always zero. */
    counter: bigint({ mode: "number" }).notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
    lastUsedAt: instant(),
  },
  (t) => [
    index().on(t.adminId),
    index().on(t.userId),
    unique("passkeys_credential_taken").on(t.credential),
    check("passkeys_subject", sql`num_nonnulls(${t.adminId}, ${t.userId}) = 1`),
  ],
);

/** A code with which someone gets in once who has lost everything else. */
export const recoveryCodes = snakeCase.table(
  "recovery_codes",
  {
    digest: bytes().primaryKey(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
    userId: uuid()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [
    index().on(t.adminId),
    index().on(t.userId),
    check("recovery_codes_subject", sql`num_nonnulls(${t.adminId}, ${t.userId}) = 1`),
  ],
);

/** A password that someone does not have any more, as a hash, so that they choose a new one and not this one again. */
export const formerPasswords = snakeCase.table(
  "former_passwords",
  {
    id: id<FormerPasswordId>(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
    userId: uuid()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "cascade" }),
    passwordHash: text().notNull(),
    replacedAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.adminId, t.replacedAt),
    index().on(t.userId, t.replacedAt),
    check("former_passwords_subject", sql`num_nonnulls(${t.adminId}, ${t.userId}) = 1`),
  ],
);

/**
 * An errand of staff in the account of a customer. Its session is gone soon after, while this stays for the customer to
 * read: who was there, as whom, why and until when.
 */
export const errands = snakeCase.table(
  "errands",
  {
    id: id<ErrandId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    adminId: uuid()
      .$type<AdminId>()
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    /** Whether they saw it as its owner. Otherwise it was as a member, who may not be one any more. */
    asOwner: boolean().notNull(),
    contactId: uuid()
      .$type<ContactId>()
      .references(() => contacts.id, { onDelete: "set null" }),
    /** Whether they could change something, and not only look. */
    mayChange: boolean().notNull(),
    reason: text().notNull(),
    /** The ticket that the reason names. It may be gone by now. */
    ticketId: uuid().$type<TicketId>(),
    createdAt: instant().notNull(),
    /** When they were there last, to a minute. */
    seenAt: instant().notNull(),
  },
  (t) => [
    index().on(t.customerId, t.id),
    index().on(t.adminId),
    index().on(t.contactId),
    check("errands_as", sql`not (${t.asOwner} and ${t.contactId} is not null)`),
    check("errands_reason", sql`${t.reason} <> '' or not ${t.mayChange}`),
  ],
);

/**
 * Someone signed in: an administrator, or a person with the account that they
 * have chosen. An administrator with an account is there on an errand.
 */
export const sessions = snakeCase.table(
  "sessions",
  {
    digest: bytes().primaryKey(),
    /** By this one it is named to people. The digest is told to nobody. */
    id: uuid()
      .$type<SessionId>()
      .notNull()
      .default(sql`uuidv7()`)
      .unique(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
    userId: uuid()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The account that was chosen or opened last. It is the one that is meant where none is named. */
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** The role as which an administrator looks at everything, if it is another than their own. */
    looksAsId: uuid()
      .$type<RoleId>()
      .references(() => roles.id, { onDelete: "set null" }),
    /** The key with which a program began it. Without the key it is no more. */
    keyId: uuid()
      .$type<ApiKeyId>()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    /** What an administrator is in the account for. */
    errandId: uuid()
      .$type<ErrandId>()
      .references(() => errands.id, { onDelete: "cascade" }),
    /** The session of an administrator in which they began the errand. Without it this one is no more. */
    fromId: uuid()
      .$type<SessionId>()
      .references((): AnyPgColumn => sessions.id, { onDelete: "cascade" }),
    ip: text().notNull(),
    device: jsonb().$type<Device>().notNull(),
    createdAt: instant().notNull(),
    /** When it was last used, to a few minutes. */
    seenAt: instant().notNull(),
    /** When whoever has it has last shown all that says who they are. Not everybody has, who was let in. */
    confirmedAt: instant(),
    /** Whether they have shown nothing but a link, so that they are in one account and nobody in person. */
    isByLink: boolean().notNull().default(false),
    expiresAt: instant().notNull(),
  },
  (t) => [
    index().on(t.expiresAt),
    index().on(t.seenAt),
    index().on(t.adminId),
    index().on(t.userId),
    index().on(t.customerId),
    check("sessions_look_of_staff", sql`${t.looksAsId} is null or ${t.adminId} is not null`),
    check("sessions_subject", sql`num_nonnulls(${t.adminId}, ${t.userId}) = 1`),
    // Staff are in an account on an errand only, which they began where they are signed in, or a program did.
    check(
      "sessions_errand",
      sql`case when ${t.adminId} is not null and ${t.customerId} is not null then ${t.errandId} is not null and num_nonnulls(${t.keyId}, ${t.fromId}) = 1 else num_nonnulls(${t.errandId}, ${t.fromId}) = 0 end`,
    ),
    index().on(t.fromId),
    index().on(t.errandId),
  ],
);

/**
 * The accounts that a session has come into. Every page says which of them it shows, so that several can be open beside
 * each other, and the log of each has who came in.
 */
export const sessionAccounts = snakeCase.table(
  "session_accounts",
  {
    digest: bytes()
      .notNull()
      .references(() => sessions.digest, { onDelete: "cascade" }),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.digest, t.customerId] }), index().on(t.customerId)],
);

/** A one-time secret sent to someone, or a one-time code that was used. */
export const tokens = snakeCase.table(
  "tokens",
  {
    digest: bytes().primaryKey(),
    purpose: tokenPurpose().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
    userId: uuid()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Where someone goes on with a link that signs them in. */
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** Where the link was sent, or with what they sign in once they have followed it. */
    email: text().$type<Email>(),
    expiresAt: instant().notNull(),
    /** A link that signs someone in is kept until it is over, to say when it was used, and with what. */
    usedAt: instant(),
    usedWith: jsonb().$type<Device>(),
  },
  (t) => [
    index().on(t.expiresAt),
    index().on(t.customerId),
    check("tokens_subject", sql`num_nonnulls(${t.adminId}, ${t.userId}) = 1`),
    check("tokens_used", sql`(${t.usedAt} is null) = (${t.usedWith} is null)`),
    check("tokens_email", sql`(${t.email} is not null) = (${t.purpose}::text in ('reset', 'restore', 'verify'))`),
  ],
);

/** A sign-in that is under way in a browser, which has shown the first thing or is to show a code from a mail. */
export const signIns = snakeCase.table(
  "sign_ins",
  {
    /** Of the token that the browser keeps. */
    digest: bytes().primaryKey(),
    stage: signInStage().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "cascade" }),
    userId: uuid()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Where a code went, or would have gone if it were somebody's. Whoever goes on with it reads the mails there. */
    email: text().$type<Email>(),
    /** What they want with the code. */
    purpose: codePurpose(),
    /** What they have shown who are asked for the second step. */
    shown: signInWay(),
    /** By which ID they are known from then on who make an account, so that a device can make a passkey for them before. */
    newUserId: uuid().$type<UserId>(),
    /** Of the token and the code together. */
    codeDigest: bytes(),
    triesLeft: integer(),
    sentAt: instant(),
    expiresAt: instant().notNull(),
  },
  (t) => [
    index().on(t.expiresAt),
    index().on(t.adminId),
    index().on(t.userId),
    check(
      "sign_ins_stage",
      sql`case ${t.stage}::text
        when 'code' then num_nonnulls(${t.email}, ${t.purpose}, ${t.codeDigest}, ${t.triesLeft}, ${t.sentAt}) = 5
          and num_nonnulls(${t.adminId}, ${t.newUserId}) = 0
        when 'new_account' then num_nonnulls(${t.email}, ${t.newUserId}) = 2
          and num_nonnulls(${t.adminId}, ${t.userId}, ${t.purpose}, ${t.codeDigest}, ${t.triesLeft}, ${t.sentAt}) = 0
        else num_nonnulls(${t.adminId}, ${t.userId}) = 1
          and num_nonnulls(${t.newUserId}, ${t.purpose}, ${t.codeDigest}, ${t.triesLeft}, ${t.sentAt}) = 0 end`,
    ),
    check("sign_ins_shown", sql`(${t.stage}::text = 'second_step') = (${t.shown} is not null)`),
    check("sign_ins_tries", sql`${t.triesLeft} >= 0`),
  ],
);

/** A browser that waits to be let in without the second step. */
export const letIns = snakeCase.table(
  "let_ins",
  {
    id: id<LetInId>(),
    /** The sign-in that it goes on with. It waits no longer than that is under way. */
    signIn: bytes()
      .notNull()
      .unique()
      .references(() => signIns.digest, { onDelete: "cascade" }),
    /** What the browser shows. */
    number: integer().notNull(),
    /** What those see who may let it in. */
    numbers: json(Schema.Array(Schema.Int)).notNull(),
    isLetIn: boolean().notNull().default(false),
    ip: text().notNull(),
    device: jsonb().$type<Device>().notNull(),
    createdAt: instant().notNull(),
    expiresAt: instant().notNull(),
  },
  (t) => [check("let_ins_number", sql`${t.numbers} @> to_jsonb(${t.number})`)],
);

/** How many wrong passwords or codes were tried lately. Once there are too many, none can be tried until then. */
export const wrongTries = snakeCase.table("wrong_tries", {
  /** A digest of for whom and by whom, as that has the address of a person. */
  subject: bytes().primaryKey(),
  tries: integer().notNull(),
  until: instant().notNull(),
});

/** An entry of the audit log. */
export const activities = snakeCase.table(
  "activities",
  {
    id: id<ActivityId>(),
    actor: actorKind().notNull(),
    /** The ID of the administrator or the person who acted. */
    actorId: uuid().$type<AdminId | UserId>(),
    /** What the API key is called with which a program acted for the administrator. */
    program: text(),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id),
    /** Whom it concerns, if it is about someone who signs in and not about an account. */
    userId: uuid()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "set null" }),
    activity: json(Activity).notNull(),
    /** The records that the entry names, as the database reads them from it. By them each finds what happened to it. */
    names: json(Names)
      .notNull()
      .generatedAlwaysAs(
        sql`jsonb_path_query_array(activity, 'strict $.** ? (@.type() == "object").keyvalue() ? (@.key like_regex "(^id|Id)$" && @.value.type() == "string").value')`,
      ),
    ip: text().notNull().default(""),
    occasion: occasion(),
    /**
     * On which errand in the account of the customer staff did it. It refers to nothing, as the account may be split and
     * the errand be there with one part and this with the other.
     */
    errandId: uuid().$type<ErrandId>(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.occasion),
    index()
      .on(t.errandId, t.id)
      .where(sql`${t.errandId} is not null`),
    index().on(t.customerId, t.id),
    index().on(t.userId, t.id),
    index().on(t.actorId, t.id),
    index().on(t.createdAt),
    index("activities_names").using("gin", t.names),
    index("activities_searchable").using("gin", sql`${searchable.activity(t)} gin_trgm_ops`),
    check("activities_actor", sql`(${t.actorId} is not null) = (${t.actor} in ('admin', 'customer'))`),
    check("activities_program", sql`${t.program} is null or ${t.actor} = 'admin'`),
  ],
);

/**
 * A mail to one of its recipients, without its secrets. Each attempt writes
 * it anew until it is sent; after that nobody sends it again.
 */
export const emailLogs = snakeCase.table(
  "email_logs",
  {
    id: id<EmailLogId>(),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** Whether it went to someone of the account, where they find it, and not to somebody else about the account. */
    isOwn: boolean().notNull(),
    mailId: uuid().$type<MailId>().notNull(),
    /** The mail account through which it left or was to leave, if it was one. A migration refers it to that. */
    accountId: uuid().$type<MailAccountId>(),
    /**
     * The project or the ticket that it is about, and the message of the ticket that it repeats. A migration refers it to
     * them, as they refer to the customers: if one of them is deleted, so is this.
     */
    projectId: uuid().$type<ProjectId>(),
    ticketId: uuid().$type<TicketId>(),
    replyId: uuid().$type<TicketReplyId>(),
    message: text().$type<MessageName>().notNull(),
    /** The template of the operator that said it in place of wsctl, or with which staff began it. */
    templateId: uuid()
      .$type<TemplateId>()
      .references(() => mailTemplates.id, { onDelete: "set null" }),
    /** What it is about, by which its readers chose to get it. */
    kind: text().$type<MailKind>().notNull(),
    /** The one thing of the account that it is about, unless that is the whole of it. */
    matter: json(AccountMatter),
    /** The records and addresses that it is about or was for. By them it is found when one of them is erased. */
    names: json(Names).notNull(),
    recipient: text().$type<Email>().notNull(),
    language: text().$type<Language>().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    /** What it was written from, so that it can go to somebody else of the account. Whatever lets its reader in is not kept. */
    content: json(Message),
    sentAt: instant(),
    /** Why it is not sent. Without a reason the operator had stopped all mails. */
    error: text(),
    /** Why a mail server gave it back later. */
    returned: text(),
    occasion: occasion(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.occasion),
    index("email_logs_searchable").using("gin", sql`${searchable.mail(t)} gin_trgm_ops`),
    unique("email_logs_once").on(t.mailId, t.recipient),
    index().on(t.accountId, t.id),
    index().on(t.customerId, t.id),
    index("email_logs_names").using("gin", t.names),
    index().on(t.projectId),
    index().on(t.ticketId),
    index().on(t.replyId),
    index()
      .on(t.message, t.sentAt)
      .where(sql`${t.sentAt} is not null`),
    index()
      .on(t.templateId, t.sentAt)
      .where(sql`${t.templateId} is not null`),
    check("email_logs_outcome", sql`${t.sentAt} is null or ${t.error} is null`),
    index()
      .on(t.recipient)
      .where(sql`${t.returned} is not null`),
    check("email_logs_returned", sql`${t.returned} is null or ${t.sentAt} is not null`),
  ],
);
