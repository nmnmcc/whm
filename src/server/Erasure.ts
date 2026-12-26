/**
 * Closing an account, and erasing it.
 *
 * Erasing keeps what the books must keep, as it was issued: invoices with their numbers, credit and debit notes,
 * payments, credit and the answers of tax authorities. Everything else of the customer goes, and so does every copy of
 * it that wsctl holds: in the log, in jobs, in mails that were sent, in what hooks were told. Nothing on servers is
 * ended, and no registrar or panel is asked.
 */
import {
  and,
  eq,
  exists,
  getTableName,
  inArray,
  isNotNull,
  isNull,
  ne,
  not,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { type PgColumn, type PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Closure } from "#domain/Closing";
import type { CustomerId, UserId } from "#domain/Ids";
import type { Email } from "#domain/Text";
import { OpenDomainStatus, OpenServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Finality from "./Finality.ts";
import { together } from "./Holders.ts";
import * as Invitations from "./Invitations.ts";
import * as Invoices from "./Invoices.ts";
import { forget, Jobs, mailCustomer } from "./Jobs.ts";
import { holding } from "./Keeping.ts";
import * as Ledger from "./Ledger.ts";
import { isProven, proof } from "./Logins.ts";
import * as Metering from "./Metering.ts";
import { Account, accountWording, auditAccount, Office } from "./Operation.ts";
import * as Services from "./Services.ts";

const { contacts, customers, users } = tables;

/** The records that only tell what happened or is to be done. Whatever names something that is erased goes with it. */
const logs = [
  tables.activities,
  tables.attempts,
  tables.digestEntries,
  tables.emailLogs,
  tables.failures,
  tables.hookDeliveries,
  tables.incomingMails,
  tables.mergerRecords,
  tables.moduleLogs,
  tables.dailyEntries,
  tables.signIns,
  tables.staffNotes,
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
  const { domainOffers, followers, forwardConsents, methodLinks, passes, paymentLinks, quotes, stockWaits, tickets } =
    tables;
  yield* writer.delete(tickets).where(sql`${tickets.guestEmail} = any(${sql.param([...keys])}::text[])`);
  yield* writer.delete(quotes).where(sql`mentions(${quotes.prospect}, ${named})`);
  yield* writer.delete(followers).where(sql`${followers.email} = any(${sql.param([...keys])}::text[])`);
  yield* writer.delete(stockWaits).where(sql`${stockWaits.email} = any(${sql.param([...keys])}::text[])`);
  yield* writer.delete(domainOffers).where(sql`${domainOffers.email} = any(${sql.param([...keys])}::text[])`);
  yield* writer.delete(forwardConsents).where(sql`${forwardConsents.email} = any(${sql.param([...keys])}::text[])`);
  yield* writer.delete(passes).where(sql`${passes.email} = any(${sql.param([...keys])}::text[])`);
  yield* writer.delete(methodLinks).where(sql`${methodLinks.recipient} = any(${sql.param([...keys])}::text[])`);
  // A link of somebody else stays good, though nobody knows any more whom it was sent to.
  const without = (address: PgColumn) =>
    sql`case when ${address} = any(${sql.param([...keys])}::text[]) then null else ${address} end`;
  yield* writer
    .update(paymentLinks)
    .set({ recipient: without(paymentLinks.recipient), receiptTo: without(paymentLinks.receiptTo) })
    .where(sql`mentions(to_jsonb(${paymentLinks}), ${named})`);
  yield* Jobs.use((jobs) => jobs.drop(keys));
});

/**
 * The addresses among some that no customer, contact, person or administrator has any more. An account that can still be
 * split off again has its own.
 */
const forgotten = Effect.fnUntraced(function* (addresses: ReadonlyArray<Email>) {
  const candidates = Array.dedupe(addresses);
  if (!Array.isReadonlyArrayNonEmpty(candidates)) return [];
  const writer = yield* Writer;
  const { admins, mergers } = tables;
  const former = sql<Email>`${mergers.former} ->> 'email'`;
  const taken = yield* Effect.all([
    writer.select({ email: customers.email }).from(customers).where(inArray(customers.email, candidates)),
    writer.select({ email: contacts.email }).from(contacts).where(inArray(contacts.email, candidates)),
    writer.select({ email: users.email }).from(users).where(inArray(users.email, candidates)),
    writer.select({ email: admins.email }).from(admins).where(inArray(admins.email, candidates)),
    writer.select({ email: former }).from(mergers).where(inArray(former, candidates)),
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
  yield* Finality.finishOf(ids);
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

const paidAfter = (day: CalendarDate.CalendarDate) => ({ paidOn: { gt: day } });

/** Accounts that nobody uses any more, and in which nothing was paid after a day. */
const isForgotten = (after: CalendarDate.CalendarDate) => ({
  status: { in: ["inactive" as const, "closed" as const] },
  NOT: { OR: [{ invoices: paidAfter(after) }, { transactions: paidAfter(after) }] },
});

/**
 * The accounts that are erased today, or one if it is among them: those that have closed and whose day has come, and
 * those in which nothing was paid for some months, if there is such a limit.
 */
export const forgettable = Effect.fnUntraced(function* (months: number | null, id?: CustomerId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  return yield* read.query.customers.findMany({
    columns: { id: true },
    where: {
      ...(id === undefined ? {} : { id }),
      credit: Amount.zero,
      OR: [
        { status: "closed", RAW: ({ closing }) => sql`${closing} ->> 'erasesOn' <= ${today}` },
        ...(months === null
          ? []
          : [isForgotten(CalendarDate.addMonths(today, -months, CalendarDate.dayOfMonth(today)))]),
      ],
      AND: [atRest, { NOT: { OR: [{ disputes: isDisputed }, { payoutRequests: isWaiting }] } }],
    },
  });
});

/** Those of them by the limit that holds. */
export const due = Effect.flatMap(holding, ({ eraseAccountsAfter }) => forgettable(eraseAccountsAfter));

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

/** How an account closes if its customer wants it. */
export const wished: Omit<Closure, "closesOn"> = { cause: "wish", erasesOn: null, isMailed: true };

/**
 * Closes the account today: its unpaid invoices are cancelled, and its services,
 * domains and orders end without anything on servers being ended. Credit
 * stays. Nobody gets into the account any more, which its customer gets a mail
 * about if they are to have one.
 */
export const close = Effect.fn("Erasure.close")(function* (closing: Omit<Closure, "closesOn">) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  if (customer.status === "closed") return yield* Ledger.refuse("account_closed");
  yield* end();
  yield* writer
    .update(customers)
    .set({ status: "closed", closing: { ...closing, closesOn: today } })
    .where(eq(customers.id, customer.id));
  if (closing.isMailed) yield* mailCustomer(customer.id, { _tag: "AccountClosed", customerId: customer.id });
  const others = yield* writer.select({ id: contacts.id }).from(contacts).where(eq(contacts.customerId, customer.id));
  yield* Effect.forEach(others, ({ id }) => Invitations.withdraw(id), { discard: true });
  return yield* auditAccount({ _tag: "AccountClosed" });
});

/** The people in the account who are in no other one. */
export const leaving = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { id } = customer;
  const mine = read.select({ id: contacts.userId }).from(contacts).where(eq(contacts.customerId, id));
  const others = (table: typeof customers | typeof contacts, account: PgColumn, person: PgColumn) =>
    exists(
      read
        .select()
        .from(table)
        .where(and(eq(person, users.id), ne(account, id))),
    );
  return yield* read
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(
      and(
        or(sql`${users.id} = ${customer.ownerId}`, inArray(users.id, mine)),
        not(others(customers, customers.id, customers.ownerId)),
        not(others(contacts, contacts.customerId, contacts.userId)),
      ),
    )
    .orderBy(users.email);
}).pipe(Effect.withSpan("Erasure.leaving"));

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
  // What it has taken in goes with it.
  yield* Finality.finish();
  yield* end();
  if ((yield* Ledger.creditNow) > 0) return yield* Ledger.refuse("account_has_credit");
  const isOwed = yield* read.query.payoutRequests.findFirst({
    where: { customerId, ...isWaiting },
    columns: { id: true },
  });
  if (isOwed !== undefined) return yield* Ledger.refuse("account_has_payouts");
  yield* together((holder) => holder.erase(customerId));
  const lone = withUsers ? yield* leaving : [];
  // From here on the database lets go of what it keeps only while an account is there.
  yield* writer
    .update(customers)
    .set({
      status: "erased",
      closing: null,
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
  yield* forgetUsers(Array.map(lone, Struct.get("id")));
  yield* forgetCopies([customerId, ...Array.map(gone, Struct.get("id")), ...trimmed]);
  return yield* auditAccount({ _tag: "CustomerErased" });
});

/** Erases an account that nobody has paid in for long, unless something has happened in it since it was found. */
export const forgetAccount = Effect.fn("Erasure.forgetAccount")(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const { eraseAccountsAfter } = yield* holding;
  const found = yield* forgettable(eraseAccountsAfter, customer.id);
  if (Array.isReadonlyArrayNonEmpty(found)) yield* erase(settings.eraseLoneUsers);
  return found;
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
    bankEntries,
    billables,
    creditEntries,
    invoiceItems,
    invoices,
    origins,
    payouts,
    referrals,
    taxIdChecks,
    transactions,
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
  yield* writer.update(billables).set({ note: "" }).where(eq(billables.customerId, customerId));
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
  yield* writer
    .update(bankEntries)
    .set({ party: "", partyAccount: "", text: "" })
    .where(
      inArray(
        bankEntries.transactionId,
        writer.select({ id: transactions.id }).from(transactions).where(eq(transactions.customerId, customerId)),
      ),
    );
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
