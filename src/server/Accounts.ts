/** The accounts of customers, and the contacts who may use them. */
import {
  and,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  max,
  min,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { Array, DateTime, Effect, Equal, Option, pipe, Predicate, type Redacted, Struct } from "effect";

import { includesAll } from "#domain/Access";
import {
  type AccountOpening,
  type ContactInput,
  contactName,
  type CustomerCard,
  type CustomerCounts,
  type CustomerCountsFilter,
  type CustomerEdit,
  type CustomerFilter,
  CustomerOrder,
  type GroupInput,
  type Introduction,
  isComplete,
  isTold,
  type NewCustomer,
  newFor,
  type OnlineCustomers,
  type Profile,
  type ProfileChange,
  type Registration,
} from "#domain/Accounts";
import * as Amount from "#domain/Amount";
import { addDays, type CalendarDate } from "#domain/CalendarDate";
import type { Cart } from "#domain/Cart";
import type { FieldKey } from "#domain/CustomFields";
import type { Receiving } from "#domain/Electronic";
import type { ContactId, CustomerGroupId, CustomerId, UserId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { size } from "#domain/Page";
import { includes } from "#domain/Permission";
import type { Settings } from "#domain/Settings";
import { Term, type TermsChange } from "#domain/Terms";
import type { CountryCode, CurrencyCode, Email } from "#domain/Text";
import { find } from "#domain/Translated";
import {
  AccountMailKind,
  type ContactMailKind,
  ContactPermission,
  type ContactState,
  LiveDomainStatus,
  LiveServiceStatus,
  LockableField,
  OpenCustomerStatus,
} from "#domain/Vocabulary";

import { Actor, asThemselves, columns, contactId } from "./Actor.ts";
import { Arrival } from "./Arrivals.ts";
import { dayIn } from "./Books.ts";
import * as Credentials from "./Credentials.ts";
import * as CustomFields from "./CustomFields.ts";
import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { containing, matching, searchable } from "./database/Search.ts";
import * as GuestTickets from "./GuestTickets.ts";
import { mail, mailCustomer, mailStaff } from "./Jobs.ts";
import { balanceOf, refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { isProven, isTwoStep, proof, requireProvenActor } from "./Logins.ts";
import * as MailDomains from "./MailDomains.ts";
import * as NewPasswords from "./NewPasswords.ts";
import {
  Account,
  accountMoney,
  asked,
  audit,
  auditAccount,
  first,
  inquiry,
  known,
  Office,
  operation,
} from "./Operation.ts";
import { postalOf, verifyArea } from "./Places.ts";
import { ofCustomer } from "./Reference.ts";
import * as SecondSteps from "./SecondSteps.ts";
import * as Sessions from "./Sessions.ts";
import * as SignIns from "./SignIns.ts";
import * as Store from "./Store.ts";
import * as Support from "./Support.ts";
import * as TaxIds from "./TaxIds.ts";
import * as Users from "./Users.ts";
import { wordingFor } from "./Wording.ts";

const { contacts, currencies, customerGroups, customers, domains, invoices, services, sessions } = tables;

const countryOf = sql`${customers.address} ->> 'country'`;

const currencyOf = Effect.fnUntraced(function* (code: CurrencyCode) {
  const { read } = yield* Database;
  const found = yield* read.query.currencies.findFirst({ where: { code } });
  return found === undefined ? yield* refuse("currency_not_offered") : found.code;
});

/** Writes down whether someone wants news and offers, for the day on which they ask since when and why. */
const noteConsent = Effect.fnUntraced(function* (
  customerId: CustomerId,
  wants: boolean,
  wanted: boolean,
  language: Language,
) {
  const { settings } = yield* Office;
  if (wants === wanted) return;
  const words = find(settings.consentText, [language, settings.language])?.text ?? null;
  yield* audit(wants ? { _tag: "ConsentGiven", words } : { _tag: "ConsentWithdrawn" }, customerId);
});

const insert = Effect.fnUntraced(function* (
  { answers = {}, ...values }: NewCustomer & { readonly ownerId: UserId },
  asking: CustomFields.Asking,
) {
  const writer = yield* Writer;
  const address = yield* verifyArea(values.address);
  yield* currencyOf(values.currency);
  const { id } = yield* known(
    first(
      writer
        .insert(customers)
        .values({ ...values, address })
        .returning({ id: customers.id }),
    ),
  );
  yield* CustomFields.answer({ _tag: "Customer", customerId: id }, answers, asking);
  yield* audit({ _tag: "AccountCreated" }, id);
  yield* noteConsent(id, values.marketing, false, values.language);
  yield* TaxIds.order({ id, taxId: values.taxId ?? "", confirmedTaxId: null });
  return id;
});

const registrations: Limits.Limit = { limit: 10, window: "1 hour" };

/** Refuses someone who wants an account and nothing else, or only what they could not order. */
const expectOrder = Effect.fnUntraced(function* (
  cart: Cart | undefined,
  { currency, language }: Pick<Introduction, "currency" | "language">,
) {
  if (cart === undefined) return yield* refuse("registration_with_order");
  return yield* Store.quote(cart, { currency, customerId: null, language });
});

/** What a visitor has to pass before wsctl does anything for an account. */
export const admit = Effect.fn("Accounts.admit")(function* (email: Email) {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["register", Limits.visitorOf(ip)], registrations);
  yield* MailDomains.admit(email);
});

/** Makes an account for a visitor, as they sign in from then on. Answers who they are, and which account it is. */
export const welcome = Effect.fn("Accounts.welcome")(function* (
  { cart, ...values }: Introduction,
  login: Pick<Users.Values, "id" | "passwordHash" | "verifiedAt">,
) {
  const { ip } = columns(yield* Actor);
  const { settings } = yield* Office;
  if (settings.registration === "closed") return yield* refuse("registration_closed");
  if (settings.registration === "order") yield* expectOrder(cart, values);
  if (!isComplete(values, settings.requiredFields)) return yield* refuse("profile_incomplete");
  const person = yield* Users.add({ ...Struct.pick(values, ["email", "language", "name"]), ...login });
  const id = yield* insert({ ...values, ownerId: person.id }, "first").pipe(asThemselves(person, ip));
  yield* mailCustomer(id, { _tag: "Welcome" });
  yield* Predicate.isNullish(login.verifiedAt)
    ? Credentials.sendVerification(person, values.email)
    : GuestTickets.claim(person.id).pipe(asThemselves(person, ip));
  return { person, customerId: id };
});

/**
 * Makes an account for whoever has shown in a browser that an address is
 * theirs, and signs them in. Answers the token of the session, and recovery
 * codes if they sign in with a passkey from then on.
 */
export const register = Effect.fn("Accounts.register")(function* (
  token: Redacted.Redacted,
  { key, ...values }: Registration,
) {
  const { ip } = columns(yield* Actor);
  // Strangers do not make wsctl hash passwords without a code.
  const { email, id } = yield* inquiry(SignIns.newcomer(token));
  const passwordHash = "password" in key ? yield* NewPasswords.hash(key.password, Option.none()) : null;
  return yield* operation(
    Effect.gen(function* () {
      const { now: verifiedAt, settings } = yield* Office;
      const { device } = yield* Arrival;
      yield* SignIns.take(token, "new_account");
      const { person } = yield* welcome({ ...values, email }, { id, passwordHash, verifiedAt });
      const { messages } = wordingFor({ language: values.language, region: null, timeZone: null }, settings);
      // Nobody is asked what to call their first passkey, so it is known by the device that made it.
      const codes =
        "passkey" in key
          ? yield* SecondSteps.keepPasskey(person, { name: messages.device(device), created: key.passkey }).pipe(
              asThemselves(person, ip),
            )
          : [];
      return { codes, token: yield* Sessions.begin(person, ["mail"]) };
    }),
  );
});

/** Makes a further account for someone who is signed in. */
export const open = Effect.fn("Accounts.open")(function* (ownerId: UserId, values: AccountOpening) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  if (settings.registration === "closed") return yield* refuse("registration_closed");
  if (!isComplete(values, settings.requiredFields)) return yield* refuse("profile_incomplete");
  yield* Limits.allow(["register", ownerId], registrations);
  const { email } = yield* asked(read.query.users.findFirst({ where: { id: ownerId }, columns: { email: true } }));
  const id = yield* insert({ ...values, email, ownerId }, "first");
  yield* mailCustomer(id, { _tag: "Welcome" });
  yield* GuestTickets.claim(ownerId);
  return id;
});

/**
 * Makes an account for someone. It belongs to whoever signs in with the
 * address. Who does not yet gets a link to choose a password, unless staff
 * send it later, as they may for accounts taken over from a panel. Who has
 * signed up with the address, but not shown that it is theirs, may be somebody
 * else and gets nothing.
 */
export const create = Effect.fn("Accounts.create")(function* (values: NewCustomer, tells = true) {
  const { read } = yield* Database;
  const before = yield* read.query.users.findFirst({ ...proof, where: { email: values.email } });
  if (before !== undefined && !isProven(before)) return yield* refuse("address_unproven");
  const owner = before === undefined ? yield* Users.add(Struct.pick(values, ["email", "language", "name"])) : before;
  const id = yield* insert({ ...values, ownerId: owner.id }, "staff");
  if (!tells) return id;
  if (before === undefined) yield* Credentials.invite({ _tag: "User", id: owner.id });
  else yield* mailCustomer(id, { _tag: "Welcome" });
  return id;
});

const update = Effect.fnUntraced(function* (values: Partial<typeof customers.$inferInsert>) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer.update(customers).set(values).where(eq(customers.id, customer.id));
});

/** What only staff can change of an account, as it is known. */
const lockedOf = (customer: typeof customers.$inferSelect, { lockedFields }: Settings) =>
  Array.filter(lockedFields, (field) => isTold(customer, field));

/** How staff read what a customer says about themselves. */
const written = ({
  address,
  name,
  phone,
  ...texts
}: Omit<Pick<Profile, LockableField>, "name"> & { readonly name: string | null }): Record<LockableField, string> => ({
  ...Struct.pick(texts, ["company", "taxId"]),
  name: name ?? "",
  phone: phone ?? "",
  address: address === null ? "" : Array.join([...postalOf(address), address.country], ", "),
});

/** Changes what customers say about themselves, and tells staff who want to know. */
export const changeProfile = Effect.fn("Accounts.changeProfile")(function* ({
  answers = {},
  ...profile
}: ProfileChange) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const before = written(customer);
  const after = written(profile);
  const changes = pipe(
    LockableField.literals,
    Array.map((field) => ({ field, before: before[field], after: after[field] })),
    Array.filter((change) => change.before !== change.after),
  );
  const locked = lockedOf(customer, settings);
  if (Array.some(changes, ({ field }) => Array.contains(locked, field))) return yield* refuse("profile_locked");
  // What the operator has come to need since is asked for where it belongs, and is in the way of no other change.
  const kept = Array.filter(settings.requiredFields, (field) => isTold(customer, field));
  if (!isComplete(profile, kept)) return yield* refuse("profile_incomplete");
  yield* update({ ...profile, address: yield* verifyArea(profile.address) });
  yield* CustomFields.answer({ _tag: "Customer", customerId: customer.id }, answers, "customer");
  yield* auditAccount({ _tag: "ProfileChanged" });
  yield* noteConsent(customer.id, profile.marketing, customer.marketing, profile.language);
  yield* TaxIds.order({ ...customer, taxId: profile.taxId });
  return Array.isReadonlyArrayNonEmpty(changes)
    ? yield* Effect.asVoid(mailStaff({ _tag: "StaffProfileChanged", customerId: customer.id, changes }))
    : undefined;
});

/** Begins or ends the news and offers. */
export const chooseNews = Effect.fn("Accounts.chooseNews")(function* (isWanted: boolean) {
  const { customer } = yield* Account;
  yield* update({ marketing: isWanted });
  yield* noteConsent(customer.id, isWanted, customer.marketing, customer.language);
});

/** Has everything about the account go to another address, and tells whoever reads the one before. */
export const moveTo = Effect.fn("Accounts.moveTo")(function* (email: Email) {
  yield* requireProvenActor;
  const { customer } = yield* Account;
  const { email: from, id: customerId } = customer;
  if (email === from) return;
  yield* update({ email });
  yield* mail({ _tag: "Addresses", customerId, to: [from] }, { _tag: "AddressChanged", email });
  yield* auditAccount({ _tag: "EmailChanged", email });
});

/** Gives an account another address, as staff do for a customer. */
export const correctAddress = Effect.fn("Accounts.correctAddress")(function* (email: Email) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const owner = yield* known(read.query.users.findFirst({ where: { id: customer.ownerId } }));
  // An owner who has never signed in cannot, if staff mistyped the address.
  return Predicate.isNull(owner.lastLoginAt) && owner.email === customer.email
    ? yield* Credentials.moveUser(owner.id, email)
    : yield* moveTo(email);
});

/** Changes what is written down about an account, as far as staff say something of it. */
export const edit = Effect.fn("Accounts.edit")(function* ({ address, answers, ...values }: CustomerEdit) {
  const { customer } = yield* Account;
  const { currency, language = customer.language, marketing, taxId } = values;
  if (currency !== undefined) yield* currencyOf(currency);
  const facts = {
    ...values,
    ...(address === undefined ? {} : { address: yield* verifyArea(address) }),
    // It is so much of the former currency.
    ...(currency === undefined || currency === customer.currency ? {} : { chargeLimit: null }),
  };
  if (Array.isReadonlyArrayNonEmpty(Struct.keys(facts))) yield* update(facts);
  if (answers !== undefined) {
    yield* CustomFields.answer({ _tag: "Customer", customerId: customer.id }, answers, "staff");
  }
  yield* auditAccount({ _tag: "ProfileChanged" });
  if (marketing !== undefined) yield* noteConsent(customer.id, marketing, customer.marketing, language);
  if (taxId !== undefined) yield* TaxIds.order({ ...customer, taxId });
});

/** Changes what is agreed with the customer. The log tells of each term that is different now. */
export const agree = Effect.fn("Accounts.agree")(function* (change: TermsChange) {
  const { customer } = yield* Account;
  const changes = Array.flatMap(Term.literals, (term) => {
    const { [term]: on = customer[term] } = change;
    return on === customer[term] ? [] : [{ term, on }];
  });
  if (!Array.isReadonlyArrayNonEmpty(changes)) return;
  yield* update(change);
  yield* Effect.forEach(changes, (changed) => auditAccount({ _tag: "TermChanged", ...changed }), { discard: true });
});

/** A password that was filled in for a custom field of an account, for staff who need it. */
export const answeredPassword = Effect.fn("Accounts.answeredPassword")(function* (key: FieldKey) {
  const { customer } = yield* Account;
  return yield* CustomFields.password(
    { _tag: "Customer", customerId: customer.id },
    key,
    (field) => ({ _tag: "FieldPasswordShown", field }),
    customer.id,
  );
});

/** A contact of the account. */
const contactOf = Effect.fnUntraced(function* (id: ContactId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* asked(read.query.contacts.findFirst({ where: { id, customerId: customer.id } }));
});

/** With which permission somebody reads on the pages what the mails of a kind say. */
const readWith: Readonly<Record<ContactMailKind, ContactPermission>> = {
  general: "profile",
  invoice: "billing",
  product: "services",
  domain: "domains",
  support: "support",
  network: "services",
};

/** Goes on only if whoever acts may do in the account what a contact may, and read what the contact gets copies of. */
const requireOwn = Effect.fnUntraced(function* ({ copies, permissions }: Pick<ContactInput, "copies" | "permissions">) {
  const acting = contactId(yield* Actor);
  if (Predicate.isNull(acting)) return undefined;
  const own = (yield* contactOf(acting)).permissions ?? [];
  if (!includesAll(own, permissions ?? [])) return yield* refuse("permission_not_yours");
  const isRead = (kind: ContactMailKind) => includes(own, "mails") || includes(own, readWith[kind]);
  return Array.every(copies, isRead) ? undefined : yield* refuse("copies_not_yours");
});

/** Changes how documents arrive, and what they name to find their reader. */
export const chooseReceiving = Effect.fn("Accounts.chooseReceiving")(function* (receiving: Receiving) {
  yield* update({ receiving });
  yield* auditAccount({ _tag: "ReceivingChosen" });
});

/** Changes which mails go to the address of the account. */
export const chooseMails = Effect.fn("Accounts.chooseMails")(function* (mailKinds: ReadonlyArray<AccountMailKind>) {
  yield* update({ mailKinds });
  yield* auditAccount({ _tag: "MailsChosen" });
});

/**
 * What stands on invoices customers do not change by way of a contact either, if
 * only staff may change it in the account.
 */
const requireUnlocked = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const { _tag } = yield* Actor;
  const isLocked = _tag === "User" && Array.some(lockedOf(customer, settings), (field) => field !== "phone");
  return isLocked ? yield* refuse("profile_locked") : undefined;
});

/** A contact who may do and read no more than whoever acts. */
const managed = Effect.fnUntraced(function* (id: ContactId) {
  const contact = yield* contactOf(id);
  yield* requireOwn(contact);
  return contact;
});

export const addContact = Effect.fn("Accounts.addContact")(function* (input: ContactInput) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* requireOwn(input);
  const address = yield* verifyArea(input.address);
  const contact = yield* known(
    first(
      writer
        .insert(contacts)
        .values({ ...input, address, customerId: customer.id })
        .returning(),
    ),
  );
  yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName(input) });
  if (Predicate.isNotNull(input.permissions)) yield* Credentials.inviteContact(contact);
  return contact.id;
});

export const editContact = Effect.fn("Accounts.editContact")(function* (id: ContactId, input: ContactInput) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const before = yield* managed(id);
  const { customer } = yield* Account;
  yield* requireOwn(input);
  const address = yield* verifyArea(input.address);
  if (customer.payerId === id) {
    if (Predicate.isNull(address)) return yield* refuse("payer_without_address");
    if (!Equal.equals(written(before), written(input))) yield* requireUnlocked;
  }
  const isLetIn = Predicate.isNotNull(input.permissions);
  const own =
    Predicate.isNull(input.name) && Predicate.isNotNull(before.userId) ? yield* Users.introduced(before.userId) : {};
  yield* writer
    .update(contacts)
    .set({ ...input, ...own, address, ...(isLetIn ? {} : { userId: null }) })
    .where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName({ ...input, ...own }) });
  if (!isLetIn) yield* Credentials.withdrawInvitation(id);
  // Whoever has not come yet needs an invitation that reaches them.
  const isNew = Predicate.isNull(before.permissions) || input.email !== before.email;
  return isLetIn && Predicate.isNull(before.userId) && isNew ? yield* Credentials.inviteContact(before) : undefined;
});

/** Has invoices written to a contact from now on, or to the customer again. */
export const choosePayer = Effect.fn("Accounts.choosePayer")(function* (id: ContactId | null) {
  const payer = Predicate.isNull(id) ? null : yield* contactOf(id);
  if (payer?.address === null) return yield* refuse("payer_without_address");
  yield* requireUnlocked;
  yield* update({ payerId: id });
  return yield* auditAccount({ _tag: "PayerChanged", payer: payer?.name ?? null });
});

/** Invites a contact again who has not come yet. The link before works no more. */
export const inviteAgain = Effect.fn("Accounts.inviteAgain")(function* (id: ContactId) {
  yield* requireProvenActor;
  const contact = yield* managed(id);
  if (Predicate.isNull(contact.permissions) || Predicate.isNotNull(contact.userId))
    return yield* refuse("invitation_not_open");
  yield* Credentials.inviteContact(contact);
  return yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName(contact) });
});

export const removeContact = Effect.fn("Accounts.removeContact")(function* (id: ContactId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const name = contactName(yield* managed(id));
  if (customer.payerId === id) yield* requireUnlocked;
  yield* writer.delete(contacts).where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "RecordDeleted", record: "contact", name });
});

/**
 * Makes a contact the owner, who becomes a contact in turn and can do
 * everything that a contact can. What either has asked stays theirs.
 */
export const handOver = Effect.fn("Accounts.handOver")(function* (id: ContactId) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const customerId = customer.id;
  const next = yield* contactOf(id);
  if (Predicate.isNull(next.userId)) return yield* refuse("contact_not_member");
  const before = yield* known(read.query.users.findFirst({ where: { id: customer.ownerId } }));
  const after = yield* known(read.query.users.findFirst({ where: { id: next.userId } }));
  yield* writer.update(contacts).set({ userId: null }).where(eq(contacts.id, id));
  yield* update({ ownerId: after.id });
  const former = yield* known(
    first(
      writer
        .insert(contacts)
        .values({
          customerId,
          userId: before.id,
          ...Struct.pick(before, ["email", "language", "lastLoginAt", "name"]),
          permissions: ContactPermission.literals,
          copies: [],
        })
        .returning({ id: contacts.id }),
    ),
  );
  yield* Support.handOver(customerId, former.id);
  yield* writer.delete(contacts).where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "OwnerChanged", owner: after.name });
  const message = { _tag: "OwnerChanged", customerId } as const;
  yield* Effect.forEach([before, after], (user) =>
    mail({ _tag: "Person", person: { _tag: "User", id: user.id } }, message),
  );
  return customer.email === before.email ? yield* moveTo(after.email) : undefined;
});

/** The account as its customer sees it. */
export const view = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return {
    ...Struct.pick(customer, [
      "name",
      "company",
      "address",
      "phone",
      "taxId",
      "language",
      "timeZone",
      "marketing",
      "email",
      "currency",
      "credit",
      "receiving",
      "createdAt",
    ]),
    postal: postalOf(customer.address),
    locked: lockedOf(customer, settings),
    taxIdState: yield* TaxIds.state,
    entryLinks: settings.entryLinks ? customer.entryLinks : null,
    mailKinds: settings.chooseMails ? customer.mailKinds : null,
    fields: yield* CustomFields.filledFields({ _tag: "Customer", customerId: customer.id }, "customer"),
  };
}).pipe(Effect.withSpan("Accounts.view"));

/** The account as staff see it. */
export const staffView = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const { confirmedTaxId: _, mailKinds, ownerId, payerId, ...shown } = customer;
  const owner = yield* known(
    read.query.users.findFirst({
      where: { id: ownerId },
      columns: { id: true, name: true, email: true, totpSecret: true },
      with: { passkeys: { columns: { id: true } } },
    }),
  );
  const group = Predicate.isNull(customer.groupId)
    ? null
    : yield* known(
        read.query.customerGroups.findFirst({
          where: { id: customer.groupId },
          columns: { id: false, discount: false },
        }),
      );
  const unpaid = yield* read.query.invoices.findMany({
    where: { customerId: customer.id, status: "unpaid" },
    columns: { payable: true, paid: true, credit: true, dueOn: true },
  });
  const sumOf = (some: typeof unpaid) => accountMoney(Amount.sumAll(Array.map(some, balanceOf)));
  return {
    ...shown,
    postal: postalOf(customer.address),
    credit: yield* accountMoney(customer.credit),
    unpaid: yield* sumOf(unpaid),
    overdue: yield* sumOf(Array.filter(unpaid, ({ dueOn }) => dueOn < today)),
    owner: { ...Struct.pick(owner, ["id", "name", "email"]), isTwoStep: isTwoStep(owner) },
    group,
    terms: Struct.pick(customer, Term.literals),
    payer: Predicate.isNull(payerId)
      ? null
      : yield* Effect.map(known(read.query.contacts.findFirst({ where: { id: payerId } })), (contact) => ({
          id: contact.id,
          name: contactName(contact),
        })),
    unwanted: settings.chooseMails ? Array.difference(AccountMailKind.literals, mailKinds) : [],
    taxIdState: yield* TaxIds.state,
    fields: yield* CustomFields.filledFields({ _tag: "Customer", customerId: customer.id }, "staff"),
  };
}).pipe(Effect.withSpan("Accounts.staffView"));

const stateOf = (
  { permissions, userId }: Pick<typeof contacts.$inferSelect, "permissions" | "userId">,
  isInvited: boolean,
): ContactState =>
  Predicate.isNull(permissions) ? "copies" : Predicate.isNotNull(userId) ? "member" : isInvited ? "invited" : "missed";

/** The contacts of the account in the order of their names. */
export const contactList = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const now = yield* DateTime.now;
  const found = yield* read.query.contacts.findMany({
    where: { customerId: customer.id },
    orderBy: { name: "asc", id: "asc" },
    columns: { customerId: false, createdAt: false },
    with: {
      user: { columns: { totpSecret: true }, with: { passkeys: { columns: { id: true } } } },
      invitation: { columns: { expiresAt: true } },
    },
  });
  return Array.map(found, ({ invitation, user, ...contact }) => ({
    ...contact,
    state: stateOf(contact, invitation !== null && DateTime.isGreaterThan(invitation.expiresAt, now)),
    isPayer: contact.id === customer.payerId,
    isTwoStep: Predicate.isNotNullish(user) && isTwoStep(user),
  }));
}).pipe(Effect.withSpan("Accounts.contactList"));

/** What each customer still has to pay, if it is anything, and since when some of it is late. */
const debtsOn = (today: CalendarDate) =>
  Effect.map(Database, ({ read }) =>
    read
      .select({
        customerId: invoices.customerId,
        owed: sql`sum(${invoices.payable} - ${invoices.paid} - ${invoices.credit})`
          .mapWith(invoices.payable)
          .as("owed"),
        overdueSince: sql`min(${invoices.dueOn}) filter (where ${invoices.dueOn} < ${today})`
          .mapWith(invoices.dueOn)
          .as("overdue_since"),
      })
      .from(invoices)
      .where(eq(invoices.status, "unpaid"))
      .groupBy(invoices.customerId)
      .as("debts"),
  );

/** Those who are there, the latest first. Staff who act for a customer are not that customer. */
export const present = Effect.gen(function* () {
  // Sessions do not tell that they are used, so this is asked each time.
  yield* beyond;
  const { read } = yield* Database;
  const here = read.$with("here").as(
    read
      .select({ id: sessions.customerId, seenAt: max(sessions.seenAt).as("seen_at") })
      .from(sessions)
      .where(and(isNotNull(sessions.customerId), isNull(sessions.adminId), gt(sessions.seenAt, yield* Sessions.lately)))
      .groupBy(sessions.customerId),
  );
  const found = yield* read
    .with(here)
    .select({
      customer: { id: customers.id, name: customers.name },
      group: { name: customerGroups.name, hue: customerGroups.hue },
      seenAt: sql`${here.seenAt}`.mapWith(sessions.seenAt),
      count: sql`count(*) over ()`.mapWith(globalThis.Number),
    })
    .from(here)
    .innerJoin(customers, eq(customers.id, here.id))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .orderBy(desc(here.seenAt))
    .limit(size);
  return {
    count: Option.match(Array.head(found), { onNone: () => 0, onSome: Struct.get("count") }),
    latest: Array.map(found, ({ customer, group, seenAt }) => ({ customer: { ...customer, group }, seenAt })),
  } satisfies OnlineCustomers;
}).pipe(Effect.withSpan("Accounts.present"));

type CustomerSelection = Omit<CustomerFilter, "before" | "order">;

const running = inArray(services.status, LiveServiceStatus.literals);
const held = inArray(domains.status, LiveDomainStatus.literals);

/** The customers that match, with what they have to pay on a day. */
const meant = Effect.fnUntraced(function* (filter: CustomerSelection) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const { country, dueWithin, groupId, joinedWithin, owing, productId, renewal, search, status } = filter;
  const joinedOn = dayIn(customers.createdAt, DateTime.zoneToString(settings.timeZone));
  const debts = yield* debtsOn(today);
  const pattern = search === undefined || search === "" ? undefined : containing(search);
  const serving = (condition: SQL | undefined) =>
    inArray(customers.id, read.select({ id: services.customerId }).from(services).where(and(running, condition)));
  const naming = (condition: SQL | undefined) =>
    inArray(customers.id, read.select({ id: domains.customerId }).from(domains).where(and(held, condition)));
  return {
    debts,
    where: and(
      status === undefined
        ? ne(customers.status, "erased")
        : status === "open"
          ? inArray(customers.status, OpenCustomerStatus.literals)
          : eq(customers.status, status),
      groupId === undefined ? undefined : eq(customers.groupId, groupId),
      owing === undefined ? undefined : owing === "any" ? gt(debts.owed, Amount.zero) : isNotNull(debts.overdueSince),
      joinedWithin === undefined ? undefined : sql`${joinedOn} > ${addDays(today, -joinedWithin)}::date`,
      country === undefined ? undefined : sql`${countryOf} = ${country}`,
      productId === undefined ? undefined : serving(eq(services.productId, productId)),
      dueWithin === undefined
        ? undefined
        : or(
            serving(lte(services.nextDue, addDays(today, dueWithin))),
            naming(lte(domains.nextDue, addDays(today, dueWithin))),
          ),
      renewal === undefined ? undefined : naming(eq(domains.autoRenew, false)),
      pattern === undefined
        ? undefined
        : or(
            matching(search, searchable.customer(customers)),
            inArray(
              customers.id,
              read
                .select({ id: domains.customerId })
                .from(domains)
                .where(matching(search, searchable.domain(domains))),
            ),
            inArray(
              customers.id,
              read
                .select({ id: services.customerId })
                .from(services)
                .where(matching(search, searchable.service(services))),
            ),
            // What customers have filled in of their custom fields, which passwords are not.
            exists(
              read
                .select({ one: sql`1` })
                .from(tables.fieldValues)
                .where(
                  and(
                    eq(tables.fieldValues.customerId, customers.id),
                    ilike(sql`${tables.fieldValues.value} #>> '{}'`, pattern),
                  ),
                ),
            ),
          ),
    ),
  };
});

/** The IDs of the customers that match, for a query about something else of them. */
export const whoMatch = Effect.fn("Accounts.whoMatch")(function* (filter: CustomerSelection) {
  const { read } = yield* Database;
  const { debts, where } = yield* meant(filter);
  return read
    .select({ id: customers.id })
    .from(customers)
    .leftJoin(debts, eq(debts.customerId, customers.id))
    .where(where);
});

/** The same as they are, those of the latest first. */
export const idsOf = Effect.fn("Accounts.idsOf")(function* (filter: CustomerSelection, most: number) {
  const found = yield* whoMatch(filter);
  return yield* found.orderBy(desc(customers.id)).limit(most);
});

/** How many customers match in each part of the list. */
export const counts = Effect.fn("Accounts.counts")(function* (filter: CustomerCountsFilter) {
  const { read } = yield* Database;
  const inPart = (part: CustomerSelection) =>
    Effect.flatMap(whoMatch({ ...filter, ...part }), (found) => read.$count(found.as("found")));
  return yield* Effect.all(
    {
      all: inPart({}),
      overdue: inPart({ owing: "overdue" }),
      recent: inPart({ joinedWithin: newFor }),
      inactive: inPart({ status: "inactive" }),
      closed: inPart({ status: "closed" }),
    } satisfies Record<keyof Omit<CustomerCounts, "duplicates">, unknown>,
    { concurrency: 3 },
  );
});

/** What some customers have of each product, without what they have added to it. */
export const productsOf = Effect.fnUntraced(function* (ids: ReadonlyArray<CustomerId>) {
  const { read } = yield* Database;
  const { products } = tables;
  const found = yield* read
    .select({ customerId: services.customerId, name: products.name, count: count() })
    .from(services)
    .innerJoin(products, eq(products.id, services.productId))
    .where(and(inArray(services.customerId, ids), running, isNull(services.parentId)))
    .groupBy(services.customerId, products.id)
    .orderBy(products.position, products.id);
  return Array.groupBy(found, Struct.get("customerId"));
});

/** The customers that match, in the order that staff ask for. */
export const list = Effect.fn("Accounts.list")(function* (filter: CustomerFilter) {
  const { read } = yield* Database;
  const { debts, where } = yield* meant(filter);
  const nextOf = (table: typeof domains | typeof services, isLive: SQL) =>
    read
      .select({ day: min(table.nextDue) })
      .from(table)
      .where(and(eq(table.customerId, customers.id), isLive));
  const nextDue = sql`least(${nextOf(services, running)}, ${nextOf(domains, held)})`;
  const order = ordered(CustomerOrder, filter, customers.id, {
    name: customers.name,
    // Whoever has nothing to pay again comes after all others.
    nextDue: sql`coalesce(extract(epoch from ${nextDue}), 1e12)`,
    // Whoever has never come in is away the longest.
    lastSignIn: sql`coalesce(extract(epoch from ${customers.lastLoginAt}), 0)`,
    // Amounts of several currencies are compared by what they are worth in the one of the operator.
    owed: sql`coalesce(${debts.owed}, 0) / 10 ^ ${currencies.decimals} / ${currencies.rate}`,
  });
  const found = yield* read
    .select({
      id: customers.id,
      name: customers.name,
      company: customers.company,
      email: customers.email,
      address: customers.address,
      group: { name: customerGroups.name, hue: customerGroups.hue },
      status: customers.status,
      createdAt: customers.createdAt,
      lastLoginAt: customers.lastLoginAt,
      nextDue: nextDue.mapWith(services.nextDue),
      currency: { code: currencies.code, decimals: currencies.decimals },
      owed: debts.owed,
      overdueSince: debts.overdueSince,
      place: order.place,
    })
    .from(customers)
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .leftJoin(debts, eq(debts.customerId, customers.id))
    .where(and(order.where, where))
    .orderBy(...order.orderBy)
    .limit(size + 1);
  const { entries, next } = order.partOf(found);
  const products = yield* productsOf(Array.map(entries, Struct.get("id")));
  return {
    entries: Array.flatMap(entries, ({ address, currency, email, owed, status: state, ...entry }) =>
      email === null || state === "erased"
        ? []
        : [
            {
              ...entry,
              email,
              status: state,
              country: address?.country ?? null,
              owed: { amount: owed ?? Amount.zero, currency },
              products: Array.map(products[entry.id] ?? [], Struct.pick(["name", "count"])),
            },
          ],
    ),
    next,
  };
});

/** What the list can be narrowed down to besides: only what some customers have, as anything else finds nobody. */
export const choices = Effect.gen(function* () {
  const { read } = yield* Database;
  const countries = yield* read
    .selectDistinct({ country: sql<CountryCode>`${countryOf}`.as("country") })
    .from(customers)
    .where(and(ne(customers.status, "erased"), isNotNull(customers.address)));
  return {
    countries: Array.map(countries, Struct.get("country")),
    products: yield* read.query.products.findMany({
      where: {
        RAW: (product) =>
          inArray(
            product.id,
            read
              .select({ id: services.productId })
              .from(services)
              .where(inArray(services.status, LiveServiceStatus.literals)),
          ),
      },
      columns: { id: true, name: true },
      orderBy: { position: "asc", id: "asc" },
    }),
  };
}).pipe(Effect.withSpan("Accounts.choices"));

/** Puts the customer into a group, or takes them out of the one that they are in. */
export const join = Effect.fn("Accounts.join")(function* (groupId: CustomerGroupId | null) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const group = groupId === null ? null : yield* asked(read.query.customerGroups.findFirst({ where: { id: groupId } }));
  if (customer.groupId === groupId) return;
  yield* update({ groupId });
  yield* auditAccount({ _tag: "GroupChanged", group: group?.name ?? null });
});

const cardOf = {
  ...ofCustomer,
  columns: { ...ofCustomer.columns, company: true, email: true, language: true },
} as const;

/** What a customer is recognised by. */
export const card = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { money, ...shown } = yield* known(read.query.customers.findFirst({ where: { id: customer.id }, ...cardOf }));
  return { ...shown, email: customer.email, currency: money } satisfies CustomerCard;
}).pipe(Effect.withSpan("Accounts.card"));

/** The customers with an open account who match, the newest first. */
export const cards = Effect.fn("Accounts.cards")(function* (search: string) {
  const { read } = yield* Database;
  const like = { ilike: containing(search) };
  const found = yield* read.query.customers.findMany({
    where: {
      status: { in: [...OpenCustomerStatus.literals] },
      OR: [{ name: like }, { company: like }, { email: like }],
    },
    orderBy: { id: "desc" },
    limit: 10,
    ...cardOf,
  });
  return Array.flatMap(found, ({ email, money, ...shown }): ReadonlyArray<CustomerCard> =>
    email === null ? [] : [{ ...shown, email, currency: money }],
  );
});

export const groups = Database.use(({ read }) => read.query.customerGroups.findMany({ orderBy: { name: "asc" } }));

const groupSaved = (name: string) => audit({ _tag: "RecordSaved", record: "customerGroup", name });

export const addGroup = Effect.fn("Accounts.addGroup")(function* (input: GroupInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(customerGroups).values(input).returning()));
  yield* groupSaved(input.name);
  return id;
});

export const editGroup = Effect.fn("Accounts.editGroup")(function* (id: CustomerGroupId, input: GroupInput) {
  const writer = yield* Writer;
  yield* asked(first(writer.update(customerGroups).set(input).where(eq(customerGroups.id, id)).returning()));
  yield* groupSaved(input.name);
});

/** Its customers stay, without its discount. */
export const removeGroup = Effect.fn("Accounts.removeGroup")(function* (id: CustomerGroupId) {
  const writer = yield* Writer;
  const { name } = yield* asked(first(writer.delete(customerGroups).where(eq(customerGroups.id, id)).returning()));
  yield* audit({ _tag: "RecordDeleted", record: "customerGroup", name });
});
