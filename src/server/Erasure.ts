/**
 * Closing an account, and erasing it.
 *
 * Erasing keeps what the books must keep, as it was issued: invoices with their numbers, credit and debit notes,
 * payments, credit and the answers of tax authorities. Everything else of the customer goes, and so does every copy of
 * it that wsctl holds: in the log, in jobs, in mails that were sent, in what hooks were told. Nothing on servers is
 * ended, and no registrar or panel is asked.
 */
import { and, eq, getTableName, inArray, isNotNull, isNull, notExists, type SQL, sql } from "drizzle-orm";
import { type PgColumn, type PgTable } from "drizzle-orm/pg-core";
import { Array, Context, Effect, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { Refused } from "#domain/Errors";
import type { CustomerId, UserId } from "#domain/Ids";
import type { Email } from "#domain/Text";
import { OpenDomainStatus, OpenServiceStatus } from "#domain/Vocabulary";

import { Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Invitations from "./Invitations.ts";
import * as Invoices from "./Invoices.ts";
import { forget, Jobs } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { isProven, proof } from "./Logins.ts";
import * as Metering from "./Metering.ts";
import type { ModuleError } from "./modules/ModuleError.ts";
import { Account, accountWording, auditAccount, Office } from "./Operation.ts";
import * as Services from "./Services.ts";

const { contacts, customers, users } = tables;

/**
 * Something besides wsctl that keeps what belongs to customers, such as a
 * plugin. What lies in a table that refers to `customers` goes and moves by
 * itself. A holder is for the rest: what it keeps elsewhere, and what an
 * account can have only once when two become one.
 */
export interface Holder {
  /** Who it is, for staff who read what it refuses. */
  readonly name: string;
  /** Forgets what it keeps of an account, which is still all there. */
  readonly erase: (customerId: CustomerId) => Taken;
  /** Makes what it keeps of one account that of another, which takes in the first. Both are still there. */
  readonly merge: (merged: CustomerId, remaining: CustomerId) => Taken;
}

/** What a holder has done, or the words in which it refuses. */
type Taken = Effect.Effect<unknown, ModuleError | Refused | Failure, Writer>;

/** Those who take part in erasing and merging, in the same transaction. Each can refuse, which undoes all of it. */
export const Holders = Context.Reference<ReadonlyArray<Holder>>("wsctl/server/Erasure/Holders", {
  defaultValue: () => [],
});

/** Has each of them take part, one after the other. */
export const together = Effect.fnUntraced(function* (part: (holder: Holder) => Taken) {
  for (const holder of yield* Holders) {
    yield* Effect.catchTag(part(holder), "ModuleError", ({ detail }) =>
      Effect.fail(new Refused({ rule: "plugin_refused", detail: `${holder.name}: ${detail}` })),
    );
  }
});

/** The records that only tell what happened or is to be done. Whatever names something that is erased goes with it. */
const logs = [
  tables.activities,
  tables.attempts,
  tables.digestEntries,
  tables.emailLogs,
  tables.failures,
  tables.hookDeliveries,
  tables.incomingMails,
  tables.moduleLogs,
  tables.dailyEntries,
  tables.signIns,
  tables.todos,
  tables.watches,
];

/** Some keys as `mentions` looks for them. */
export const setOf = (keys: ReadonlyArray<string>) =>
  sql`(select jsonb_object_agg(key, true) from unnest(${sql.param([...keys])}::text[]) as key)`;

/**
 * Forgets every copy that names one of some keys: the IDs of records that are
 * gone, and addresses that nobody here has any more. The database looks
 * through each row as a whole, so that no column is overlooked.
 */
export const forgetCopies = Effect.fn("Erasure.forgetCopies")(function* (keys: ReadonlyArray<string>) {
  if (!Array.isReadonlyArrayNonEmpty(keys)) return;
  const writer = yield* Writer;
  const named = setOf(keys);
  yield* Effect.forEach(logs, (table) => writer.delete(table).where(sql`mentions(to_jsonb(${table}), ${named})`), {
    discard: true,
  });
  // Who wrote or was offered something without an account is known by nothing but the address.
  const { followers, paymentLinks, quotes, tickets } = tables;
  yield* writer.delete(tickets).where(sql`${tickets.guestEmail} = any(${sql.param([...keys])}::text[])`);
  yield* writer.delete(quotes).where(sql`mentions(${quotes.prospect}, ${named})`);
  yield* writer.delete(followers).where(sql`${followers.email} = any(${sql.param([...keys])}::text[])`);
  // A link of somebody else stays good, though nobody knows any more whom it was sent to.
  const without = (address: PgColumn) =>
    sql`case when ${address} = any(${sql.param([...keys])}::text[]) then null else ${address} end`;
  yield* writer
    .update(paymentLinks)
    .set({ recipient: without(paymentLinks.recipient), receiptTo: without(paymentLinks.receiptTo) })
    .where(sql`mentions(to_jsonb(${paymentLinks}), ${named})`);
  yield* Jobs.use((jobs) => jobs.drop(keys));
});

/** The addresses among some that no customer, contact, person or administrator has any more. */
const forgotten = Effect.fnUntraced(function* (addresses: ReadonlyArray<Email>) {
  const candidates = Array.dedupe(addresses);
  if (!Array.isReadonlyArrayNonEmpty(candidates)) return [];
  const writer = yield* Writer;
  const { admins } = tables;
  const taken = yield* Effect.all([
    writer.select({ email: customers.email }).from(customers).where(inArray(customers.email, candidates)),
    writer.select({ email: contacts.email }).from(contacts).where(inArray(contacts.email, candidates)),
    writer.select({ email: users.email }).from(users).where(inArray(users.email, candidates)),
    writer.select({ email: admins.email }).from(admins).where(inArray(admins.email, candidates)),
  ]);
  const kept = new Set(Array.flatMap(taken, Array.map(Struct.get("email"))));
  return Array.filter(candidates, (address) => !kept.has(address));
});

/**
 * Forgets some people who sign in, with everything that they alone are, and
 * every copy of it. What they did in accounts that stay stays with them.
 */
export const forgetUsers = Effect.fn("Erasure.forgetUsers")(function* (ids: ReadonlyArray<UserId>) {
  if (!Array.isReadonlyArrayNonEmpty(ids)) return;
  const writer = yield* Writer;
  const { read } = yield* Database;
  const gone = yield* read.query.users.findMany({ ...proof, where: { id: { in: [...ids] } } });
  yield* writer.delete(users).where(inArray(users.id, [...ids]));
  yield* forgetCopies([
    ...Array.map(gone, Struct.get("id")),
    // Whoever signed up with the address of somebody else has nothing of theirs deleted.
    ...(yield* forgotten(Array.map(Array.filter(gone, isProven), Struct.get("email")))),
  ]);
});

/** What the books keep of an erased account, as it was issued. `trim` takes away what of it was never in them. */
const books = [
  tables.affiliates,
  tables.billables,
  tables.creditEntries,
  tables.invoices,
  // They keep an import from bringing back what was erased.
  tables.origins,
  tables.taxIdChecks,
  tables.transactions,
];

/** Deletes those records of an account in one table for which something is true, and answers with their IDs. */
const deleteOwned = Effect.fnUntraced(function* (
  table: PgTable & { readonly id: PgColumn; readonly customerId: PgColumn },
  customerId: CustomerId,
  ...also: ReadonlyArray<SQL>
) {
  const writer = yield* Writer;
  const gone = yield* writer
    .delete(table)
    .where(and(eq(table.customerId, customerId), ...also))
    .returning({ id: sql<string>`${table.id}::text` });
  return Array.map(gone, Struct.get("id"));
});

/** Disputes that are not decided. */
export const isDisputed = { state: { in: ["answer" as const, "waits" as const] } };

/** Money that the customer waits for. */
export const isWaiting = { outcome: { isNull: true as const } };

/** Accounts for which nothing runs and nothing is open. */
export const atRest = {
  NOT: {
    OR: [
      { services: { status: { in: [...OpenServiceStatus.literals] } } },
      { domains: { status: { in: [...OpenDomainStatus.literals] } } },
      { invoices: { status: { in: ["draft" as const, "unpaid" as const] } } },
      { orders: { status: "pending" as const } },
    ],
  },
};

/** The accounts that the settings have erased today, as nothing was paid in them for long, or one if it is among them. */
export const forgettable = Effect.fnUntraced(function* (id?: CustomerId) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const months = settings.eraseAccountsAfter;
  if (months === null) return [];
  const paid = { paidOn: { gt: CalendarDate.addMonths(today, -months, CalendarDate.dayOfMonth(today)) } };
  return yield* read.query.customers.findMany({
    columns: { id: true },
    where: {
      ...(id === undefined ? {} : { id }),
      status: { in: ["inactive", "closed"] },
      credit: Amount.zero,
      AND: [
        atRest,
        {
          NOT: {
            OR: [{ invoices: paid }, { transactions: paid }, { disputes: isDisputed }, { payoutRequests: isWaiting }],
          },
        },
      ],
    },
  });
});

/** Ends all that the account has and owes, here alone: no panel and no registrar is asked. */
const end = Effect.fnUntraced(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const { messages } = yield* accountWording;
  const customerId = customer.id;
  const { invoices, services, domains, orders } = tables;
  const open = yield* writer
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.customerId, customerId), inArray(invoices.status, ["draft", "unpaid"])))
    .orderBy(invoices.id);
  yield* Effect.forEach(
    open,
    ({ id }) =>
      Effect.flatMap(Ledger.invoiceOf(id), (invoice) =>
        Invoices.withdraw(invoice, "withdrawn", messages.invoice.withdrawn),
      ),
    { discard: true },
  );
  yield* writer
    .update(services)
    .set({
      ...Services.notSuspended,
      status: "cancelled",
      terminatedOn: sql`coalesce(${services.terminatedOn}, ${today})`,
    })
    .where(and(eq(services.customerId, customerId), inArray(services.status, [...OpenServiceStatus.literals])));
  yield* Metering.letGo;
  yield* writer
    .update(domains)
    .set({ status: "cancelled" })
    .where(and(eq(domains.customerId, customerId), inArray(domains.status, [...OpenDomainStatus.literals])));
  yield* writer
    .update(orders)
    .set({ status: "cancelled" })
    .where(and(eq(orders.customerId, customerId), eq(orders.status, "pending")));
});

/**
 * Closes the account: its unpaid invoices are cancelled, and its services,
 * domains and orders end without anything on servers being ended. Credit
 * stays. Nobody gets into the account any more.
 */
export const close = Effect.fn("Erasure.close")(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  if (customer.status === "closed") return yield* Ledger.refuse("account_closed");
  yield* end();
  yield* writer.update(customers).set({ status: "closed" }).where(eq(customers.id, customer.id));
  const others = yield* writer.select({ id: contacts.id }).from(contacts).where(eq(contacts.customerId, customer.id));
  yield* Effect.forEach(others, ({ id }) => Invitations.withdraw(id), { discard: true });
  return yield* auditAccount({ _tag: "AccountClosed" });
});

/**
 * Erases the account. What it has and owes ends as if it were closed. Credit
 * that it holds or waits for is the customer's money, and a dispute that is
 * open needs what is known of them, so with either it stays. People who can get into no other
 * account go too, if `withUsers`.
 */
export const erase = Effect.fn("Erasure.erase")(function* (withUsers: boolean) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const customerId = customer.id;
  const disputed = yield* read.query.disputes.findFirst({
    where: { customerId, ...isDisputed },
    columns: { id: true },
  });
  if (disputed !== undefined) return yield* Ledger.refuse("account_disputed");
  yield* end();
  if ((yield* Ledger.creditNow) > 0) return yield* Ledger.refuse("account_has_credit");
  const isOwed = yield* read.query.payoutRequests.findFirst({
    where: { customerId, ...isWaiting },
    columns: { id: true },
  });
  if (isOwed !== undefined) return yield* Ledger.refuse("account_has_payouts");
  yield* together((holder) => holder.erase(customerId));
  const people = yield* writer
    .select({ userId: contacts.userId })
    .from(contacts)
    .where(eq(contacts.customerId, customerId));
  // From here on the database lets go of what it keeps only while an account is there.
  yield* writer
    .update(customers)
    .set({
      status: "erased",
      ownerId: null,
      email: null,
      name: "",
      company: "",
      address: null,
      phone: null,
      taxId: "",
      confirmedTaxId: null,
      timeZone: null,
      payerId: null,
      payoutAccount: null,
      gateway: null,
      marketing: "none",
      newsOn: null,
      lastLoginAt: null,
      receiving: { ...customer.receiving, leitwegId: null, reference: "", peppolId: null },
    })
    .where(eq(customers.id, customerId));
  yield* forgetPayMethods(customerId);
  yield* letGo(customerId);
  const kept = sql.param(Array.map(books, getTableName));
  const gone = yield* writer
    .select({ id: sql<string>`gone.id` })
    .from(sql`sweep_account(${customerId}, ${kept}::text[]::regclass[]) as gone(id)`);
  const trimmed = yield* trim(customerId);
  const lone = withUsers
    ? yield* loneUsers([
        customer.ownerId,
        ...Array.filter(Array.map(people, Struct.get("userId")), Predicate.isNotNull),
      ])
    : [];
  yield* forgetUsers(lone);
  yield* forgetCopies([customerId, ...Array.map(gone, Struct.get("id")), ...trimmed]);
  return yield* auditAccount({ _tag: "CustomerErased" });
});

/** Erases an account that nobody has paid in for long, unless something has happened in it since it was found. */
export const forgetAccount = Effect.fn("Erasure.forgetAccount")(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const found = yield* forgettable(customer.id);
  if (Array.isReadonlyArrayNonEmpty(found)) yield* erase(settings.eraseLoneUsers);
  return found;
});

/** Those among some people who are in no account. */
const loneUsers = Effect.fnUntraced(function* (ids: ReadonlyArray<UserId>) {
  const writer = yield* Writer;
  const found = yield* writer
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        inArray(users.id, [...ids]),
        notExists(writer.select().from(customers).where(eq(customers.ownerId, users.id))),
        notExists(writer.select().from(contacts).where(eq(contacts.userId, users.id))),
      ),
    );
  return Array.map(found, Struct.get("id"));
});

/**
 * Takes away what lies with the books and was never in them: invoices that
 * never got a number and never held money, such as drafts and proformas, work
 * that was not billed, what an affiliate was never paid, and the answers of tax
 * authorities if no invoice relies on them.
 */
const trim = Effect.fnUntraced(function* (customerId: CustomerId) {
  const writer = yield* Writer;
  const {
    affiliates,
    allocations,
    billables,
    creditEntries,
    invoiceItems,
    invoices,
    origins,
    payouts,
    referrals,
    taxIdChecks,
  } = tables;
  const drafts = yield* deleteOwned(
    invoices,
    customerId,
    isNull(invoices.number),
    notExists(writer.select().from(allocations).where(eq(allocations.invoiceId, invoices.id))),
    notExists(writer.select().from(creditEntries).where(eq(creditEntries.invoiceId, invoices.id))),
  );
  const work = yield* deleteOwned(
    billables,
    customerId,
    notExists(writer.select().from(invoiceItems).where(eq(invoiceItems.billableId, billables.id))),
  );
  const own = writer.select({ id: affiliates.id }).from(affiliates).where(eq(affiliates.customerId, customerId));
  yield* writer.delete(referrals).where(inArray(referrals.affiliateId, own));
  yield* deleteOwned(
    affiliates,
    customerId,
    notExists(writer.select().from(payouts).where(eq(payouts.affiliateId, affiliates.id))),
  );
  yield* writer
    .update(affiliates)
    .set({ code: sql`${affiliates.id}::text` })
    .where(eq(affiliates.customerId, customerId));
  // What a record said there can be guessed from it.
  yield* writer.update(origins).set({ digest: "" }).where(eq(origins.customerId, customerId));
  yield* deleteOwned(
    taxIdChecks,
    customerId,
    notExists(
      writer
        .select()
        .from(invoices)
        .where(and(eq(invoices.customerId, customerId), isNotNull(invoices.number))),
    ),
  );
  return [...drafts, ...work];
});

/**
 * Lets go of what holds on to records of the account: the invoices that a
 * payment of several at once named, which was never made, and the time worked
 * on its projects. What time was billed as stays in the books.
 */
const letGo = Effect.fnUntraced(function* (customerId: CustomerId) {
  const writer = yield* Writer;
  const { jointPaymentInvoices, jointPayments, paymentLinks, projects, timeEntries } = tables;
  const own = writer
    .select({ id: jointPayments.id })
    .from(jointPayments)
    .where(eq(jointPayments.customerId, customerId));
  yield* writer.delete(paymentLinks).where(inArray(paymentLinks.jointPaymentId, own));
  yield* writer.delete(jointPaymentInvoices).where(inArray(jointPaymentInvoices.jointPaymentId, own));
  yield* writer
    .delete(timeEntries)
    .where(
      inArray(
        timeEntries.projectId,
        writer.select({ id: projects.id }).from(projects).where(eq(projects.customerId, customerId)),
      ),
    );
});

/** Has the processors of the payment methods of the account forget them, as they are forgotten here. */
const forgetPayMethods = Effect.fnUntraced(function* (customerId: CustomerId) {
  const writer = yield* Writer;
  const { payMethods } = tables;
  const kept = yield* writer
    .select({ gateway: payMethods.gateway, token: payMethods.token, digest: payMethods.digest })
    .from(payMethods)
    .where(eq(payMethods.customerId, customerId));
  yield* Effect.forEach(kept, forget, { discard: true });
});
