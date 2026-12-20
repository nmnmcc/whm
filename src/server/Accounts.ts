/** The accounts of customers, and the contacts who may use them. */
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { Array, Effect, Equal, Predicate, Struct } from "effect";

import type {
  ContactInput,
  CustomerCard,
  CustomerEdit,
  CustomerFilter,
  GroupInput,
  NewCustomer,
  Profile,
  Registration,
} from "#domain/Accounts";
import * as Amount from "#domain/Amount";
import type { EmailChange } from "#domain/Credentials";
import type { ContactId, CustomerGroupId, CustomerId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { Person } from "#domain/Person";
import type { CurrencyCode, Email } from "#domain/Text";
import { LiveDomainStatus, LiveServiceStatus, type ProfileField } from "#domain/Vocabulary";

import { Actor, columns } from "./Actor.ts";
import * as Credentials from "./Credentials.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given, matching, searchable } from "./database/Search.ts";
import { mailCustomer, mailStaff } from "./Jobs.ts";
import { balanceOf, refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import {
  Account,
  accountMoney,
  asked,
  audit,
  auditAccount,
  first,
  known,
  Office,
  operation,
  withAccount,
} from "./Operation.ts";
import { addressLines } from "./Places.ts";
import { ofCustomer } from "./Reference.ts";
import { Passwords } from "./security/Passwords.ts";
import * as Sessions from "./Sessions.ts";
import * as TaxIds from "./TaxIds.ts";

const { contacts, customerGroups, customers } = tables;

const currencyOf = Effect.fnUntraced(function* (code: CurrencyCode) {
  const { read } = yield* Database;
  const found = yield* read.query.currencies.findFirst({ where: { code } });
  return found === undefined ? yield* refuse("currency_not_offered") : found.code;
});

const insert = Effect.fnUntraced(function* (values: typeof customers.$inferInsert) {
  const writer = yield* Writer;
  yield* currencyOf(values.currency);
  const { id } = yield* known(first(writer.insert(customers).values(values).returning({ id: customers.id })));
  yield* audit({ _tag: "AccountCreated" }, id);
  yield* TaxIds.order({ id, taxId: values.taxId ?? "", confirmedTaxId: null });
  return id;
});

const registrations: Limits.Limit = { limit: 10, window: "1 hour" };

/** Makes an account for a visitor and signs them in. Answers the token of the session. */
export const register = Effect.fn("Accounts.register")(function* ({ password, ...values }: Registration) {
  const passwords = yield* Passwords;
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["register", Limits.visitorOf(ip)], registrations);
  const passwordHash = yield* passwords.hash(password);
  return yield* operation(
    Effect.gen(function* () {
      const { now, settings } = yield* Office;
      if (!settings.registration) return yield* refuse("registration_closed");
      const id = yield* insert({ ...values, passwordHash, lastLoginAt: now });
      yield* mailCustomer(id, { _tag: "Welcome" });
      if (settings.verifyEmail) yield* Credentials.sendVerification(id);
      return yield* Sessions.begin({ _tag: "Customer", id });
    }),
  );
});

/** Makes an account for someone, who gets a link to choose a password. */
export const create = Effect.fn("Accounts.create")(function* (values: NewCustomer) {
  const id = yield* insert(values);
  yield* Credentials.invite({ _tag: "Customer", id });
  return id;
});

const ownerOf = (id: CustomerId): Person => ({ _tag: "Customer", id });

const update = Effect.fnUntraced(function* (values: Partial<typeof customers.$inferInsert>) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer.update(customers).set(values).where(eq(customers.id, customer.id));
});

/** Changes some of what is known about the customer. Answers what is different now. */
const revise = Effect.fnUntraced(function* (
  values: Partial<Pick<typeof customers.$inferSelect, Exclude<ProfileField, "notices">>>,
) {
  const { customer } = yield* Account;
  const changed = Array.filter(Struct.keys(values), (field) => !Equal.equals(values[field], customer[field]));
  if (!Array.isReadonlyArrayNonEmpty(changed)) return changed;
  yield* update(values);
  yield* auditAccount({ _tag: "ProfileChanged", changed });
  return changed;
});

/** Changes what customers say about themselves. */
export const changeProfile = Effect.fn("Accounts.changeProfile")(function* (profile: Profile) {
  const { customer } = yield* Account;
  const changed = yield* revise(profile);
  yield* TaxIds.order({ ...customer, taxId: profile.taxId });
  if (!Array.isReadonlyArrayNonEmpty(changed)) return;
  yield* mailStaff({ _tag: "StaffProfile", customerId: customer.id, changed });
});

/** The address has changed, and nobody has shown yet that the new one is the customer's. */
const moveTo = Effect.fnUntraced(function* (email: Email) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  yield* update({ email, verifiedAt: null });
  yield* Credentials.moved(ownerOf(customer.id), customer.email, email);
  if (settings.verifyEmail) yield* Credentials.sendVerification(customer.id);
});

/** Changes the address with which the owner signs in, and to which everything is sent. */
export const changeEmail = Effect.fn("Accounts.changeEmail")(function* (
  id: CustomerId,
  { email, password }: EmailChange,
) {
  yield* Credentials.confirm(ownerOf(id), password);
  yield* operation(
    withAccount(id)(
      Effect.andThen(moveTo(email), mailStaff({ _tag: "StaffProfile", customerId: id, changed: ["email"] })),
    ),
  );
});

/** Changes an account as staff see it. */
export const edit = Effect.fn("Accounts.edit")(function* ({ email, ...values }: CustomerEdit) {
  const { customer } = yield* Account;
  yield* currencyOf(values.currency);
  yield* revise(values);
  yield* TaxIds.order({ ...customer, taxId: values.taxId });
  if (email === customer.email) return;
  yield* moveTo(email);
  if (Predicate.isNull(customer.passwordHash)) yield* Credentials.invite(ownerOf(customer.id));
});

/** Opens an account again, or marks one that is open as no longer in use. */
export const mark = Effect.fn("Accounts.mark")(function* (status: "active" | "inactive") {
  yield* revise({ status });
});

/** Closes an account in which nothing runs and nothing is owed. Nobody signs in to it any more. */
export const close = Effect.fn("Accounts.close")(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const customerId = customer.id;
  const open = yield* Effect.all([
    read.query.services.findFirst({
      where: { customerId, status: { in: [...LiveServiceStatus.literals] } },
      columns: { id: true },
    }),
    read.query.domains.findFirst({
      where: { customerId, status: { in: [...LiveDomainStatus.literals] } },
      columns: { id: true },
    }),
    read.query.invoices.findFirst({ where: { customerId, status: "unpaid" }, columns: { id: true } }),
  ]);
  if (Array.some(open, Predicate.isNotUndefined)) return yield* refuse("account_in_use");
  yield* update({ status: "closed" });
  yield* Credentials.shutOut(ownerOf(customerId));
  const others = yield* read.query.contacts.findMany({ where: { customerId }, columns: { id: true } });
  yield* Effect.forEach(others, ({ id }) => Credentials.shutOut({ _tag: "Contact", id, customerId }));
  return yield* auditAccount({ _tag: "AccountClosed" });
});

/** A contact of the account. */
const contactOf = Effect.fnUntraced(function* (id: ContactId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* asked(read.query.contacts.findFirst({ where: { id, customerId: customer.id } }));
});

/** The contact as someone who signs in, for staff who help them with that. */
export const contactPerson = (id: ContactId) =>
  Effect.map(contactOf(id), ({ customerId }): Person => ({ _tag: "Contact", id, customerId }));

export const addContact = Effect.fn("Accounts.addContact")(function* (input: ContactInput) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const customerId = customer.id;
  const { id } = yield* known(
    first(
      writer
        .insert(contacts)
        .values({ ...input, customerId })
        .returning({ id: contacts.id }),
    ),
  );
  yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: input.name });
  if (input.canSignIn) yield* Credentials.invite({ _tag: "Contact", id, customerId });
  return id;
});

export const editContact = Effect.fn("Accounts.editContact")(function* (id: ContactId, input: ContactInput) {
  const writer = yield* Writer;
  const { customerId, ...before } = yield* contactOf(id);
  const person: Person = { _tag: "Contact", id, customerId };
  yield* writer
    .update(contacts)
    .set(input.canSignIn ? input : { ...input, passwordHash: null, totpSecret: null })
    .where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: input.name });
  const hasMoved = input.email !== before.email;
  if (hasMoved) yield* Credentials.moved(person, before.email, input.email);
  if (!input.canSignIn) yield* Credentials.shutOut(person);
  // Whoever has chosen no password yet needs a link that still works.
  if (input.canSignIn && Predicate.isNull(before.passwordHash) && (hasMoved || !before.canSignIn)) {
    yield* Credentials.invite(person);
  }
});

export const removeContact = Effect.fn("Accounts.removeContact")(function* (id: ContactId) {
  const writer = yield* Writer;
  const { name } = yield* contactOf(id);
  yield* writer.delete(contacts).where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "RecordDeleted", record: "contact", name });
});

/** The account as its customer sees it. */
export const view = Effect.gen(function* () {
  const { customer } = yield* Account;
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
      "createdAt",
    ]),
    taxIdState: yield* TaxIds.state,
    isVerified: Predicate.isNotNull(customer.verifiedAt),
  };
}).pipe(Effect.withSpan("Accounts.view"));

/** The account as staff see it. */
export const staffView = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { confirmedTaxId: _, passwordHash, totpSecret, verifiedAt, ...shown } = customer;
  const unpaid = yield* read.query.invoices.findMany({
    where: { customerId: customer.id, status: "unpaid" },
    columns: { total: true, paid: true, credit: true },
  });
  return {
    ...shown,
    postal: Predicate.isNull(customer.address) ? [] : addressLines(customer.address),
    credit: yield* accountMoney(customer.credit),
    unpaid: yield* accountMoney(Amount.sumAll(Array.map(unpaid, balanceOf))),
    taxIdState: yield* TaxIds.state,
    isVerified: Predicate.isNotNull(verifiedAt),
    hasPassword: Predicate.isNotNull(passwordHash),
    hasTotp: Predicate.isNotNull(totpSecret),
  };
}).pipe(Effect.withSpan("Accounts.staffView"));

/** The contacts of the account in the order of their names. */
export const contactList = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.contacts.findMany({
    where: { customerId: customer.id },
    orderBy: { name: "asc", id: "asc" },
    columns: { customerId: false, passwordHash: false, createdAt: false },
  });
  return Array.map(found, ({ totpSecret, ...contact }) => ({ ...contact, hasTotp: Predicate.isNotNull(totpSecret) }));
}).pipe(Effect.withSpan("Accounts.contactList"));

/** The customers that match, the newest first. */
export const list = Effect.fn("Accounts.list")(function* ({ before, groupId, search, status }: CustomerFilter) {
  const { read } = yield* Database;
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
      services: read.$count(
        tables.services,
        and(eq(tables.services.customerId, customers.id), inArray(tables.services.status, LiveServiceStatus.literals)),
      ),
    })
    .from(customers)
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .where(
      and(
        before === undefined ? undefined : lt(customers.id, before),
        status === undefined ? undefined : eq(customers.status, status),
        groupId === undefined ? undefined : eq(customers.groupId, groupId),
        matching(search, searchable.customer(customers)),
      ),
    )
    .orderBy(desc(customers.id))
    .limit(size + 1);
  return pageOf(Array.map(found, ({ address, ...entry }) => ({ ...entry, country: address?.country ?? null })));
});

const cardOf = { ...ofCustomer, columns: { ...ofCustomer.columns, company: true, email: true } } as const;

/** What a customer is recognised by. */
export const card = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { money, ...shown } = yield* known(read.query.customers.findFirst({ where: { id: customer.id }, ...cardOf }));
  return { ...shown, currency: money } satisfies CustomerCard;
}).pipe(Effect.withSpan("Accounts.card"));

/** The customers with an open account who match, the newest first. */
export const cards = Effect.fn("Accounts.cards")(function* (search: string) {
  const { read } = yield* Database;
  const found = yield* read.query.customers.findMany({
    where: { status: { ne: "closed" }, RAW: (customer) => given(matching(search, searchable.customer(customer))) },
    orderBy: { id: "desc" },
    limit: 10,
    ...cardOf,
  });
  return Array.map(found, ({ money, ...shown }): CustomerCard => ({ ...shown, currency: money }));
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
