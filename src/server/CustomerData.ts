/**
 * Everything that is kept about a customer, as one JSON file. Each part is
 * some tables with all of their columns but secrets: what is sealed, and
 * whatever is named a password, a secret or a token, so that a column that is
 * added later is in the file unless it is one of those.
 */
import { type AnyColumn, getTableColumns, type SQL, sql, type Table } from "drizzle-orm";
import { Array, DateTime, Effect, Record, Result, Schema, Stream, String } from "effect";

import { type DataPart, type DataQuery, partsOf } from "#domain/CustomerData";
import type { CustomerId } from "#domain/Ids";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Account, auditAccount, Office } from "./Operation.ts";

const {
  activities,
  allocations,
  attachments,
  bankEntries,
  bankPayers,
  billables,
  cancelRequests,
  contacts,
  corrections,
  creditEntries,
  customerFiles,
  customerNotes,
  customers,
  disputes,
  domains,
  errands,
  emailLogs,
  fieldValues,
  formerAccounts,
  forwardConsents,
  invoiceItems,
  invoices,
  jointPayments,
  mergers,
  orders,
  methodLinks,
  passes,
  paymentLinks,
  payMethods,
  payoutRequests,
  projectFiles,
  projectMessages,
  projects,
  projectTasks,
  quoteFiles,
  quoteChanges,
  quoteOrders,
  quoteItems,
  quoteMessages,
  quotes,
  services,
  stockWaits,
  taxIdChecks,
  ticketReplies,
  tickets,
  transactions,
  users,
  watchedNames,
} = tables;

/** A table of a part, and which of its rows are the customer's. */
interface Source {
  readonly table: Table;
  readonly mine: SQL;
}

const isSecret = (key: string, column: AnyColumn) =>
  column.getSQLType() === "bytea" || /password|secret|token/i.test(key);

/** The names of the columns of a table that never leave it. */
const secretsOf = (table: Table) =>
  Array.filterMap(Record.toEntries(getTableColumns(table)), ([key, column]) =>
    isSecret(key, column) ? Result.succeed(column.name) : Result.failVoid,
  );

/** The rows of a table that belong to some rows of another. */
const of = (table: Table, parent: AnyColumn, rows: SQL) => ({ table, mine: sql`${parent} in (${rows})` });

const sourcesOf = (id: CustomerId): Readonly<Record<DataPart, Readonly<Record<string, Source>>>> => {
  const own = (table: Table, customer: AnyColumn) => ({ table, mine: sql`${customer} = ${id}` });
  const invoicesOf = sql`select ${invoices.id} from ${invoices} where ${invoices.customerId} = ${id}`;
  const repliesOf = sql`select ${ticketReplies.id} from ${ticketReplies}
    join ${tickets} on ${tickets.id} = ${ticketReplies.ticketId} where ${tickets.customerId} = ${id}`;
  const quotesOf = sql`select ${quotes.id} from ${quotes} where ${quotes.customerId} = ${id}`;
  const projectsOf = sql`select ${projects.id} from ${projects} where ${projects.customerId} = ${id}`;
  const servicesOf = sql`select ${services.id} from ${services} where ${services.customerId} = ${id}`;
  const ticketsOf = sql`select ${tickets.id} from ${tickets} where ${tickets.customerId} = ${id}`;
  return {
    profile: {
      customer: own(customers, customers.id),
      // The person who signs in as its owner. What they sign in with is sealed or named so, and stays out.
      owner: of(users, users.id, sql`select ${customers.ownerId} from ${customers} where ${customers.id} = ${id}`),
      contacts: own(contacts, contacts.customerId),
      payMethods: own(payMethods, payMethods.customerId),
      taxIdChecks: own(taxIdChecks, taxIdChecks.customerId),
      // What staff noted about the customer is kept about the customer too.
      notes: own(customerNotes, customerNotes.customerId),
      // What files are called and how large they are, as with tickets.
      files: own(customerFiles, customerFiles.customerId),
      // What is filled into custom fields. Passwords are sealed, and stay out.
      fields: own(fieldValues, fieldValues.customerId),
      // What another account said that has become part of this one, as long as it can be had back.
      mergers: own(mergers, mergers.customerId),
      formerAccounts: own(formerAccounts, formerAccounts.customerId),
    },
    orders: { orders: own(orders, orders.customerId), stockWaits: own(stockWaits, stockWaits.customerId) },
    services: {
      services: own(services, services.customerId),
      cancelRequests: of(cancelRequests, cancelRequests.serviceId, servicesOf),
      // Whom they have let into a control panel. What is in the links is not kept.
      passes: of(passes, passes.serviceId, servicesOf),
      billables: own(billables, billables.customerId),
      fields: of(fieldValues, fieldValues.serviceId, servicesOf),
    },
    domains: {
      domains: own(domains, domains.customerId),
      watchedNames: own(watchedNames, watchedNames.customerId),
      // Who was asked whether mail may be forwarded to them. What is in the links is not kept.
      forwardConsents: own(forwardConsents, forwardConsents.customerId),
    },
    billing: {
      invoices: own(invoices, invoices.customerId),
      invoiceItems: of(invoiceItems, invoiceItems.invoiceId, invoicesOf),
      corrections: of(corrections, corrections.invoiceId, invoicesOf),
      quotes: own(quotes, quotes.customerId),
      quoteItems: of(quoteItems, quoteItems.quoteId, quotesOf),
      quoteChanges: of(quoteChanges, quoteChanges.quoteId, quotesOf),
      // The names that it registers. What else it orders is sealed, and stays out.
      quoteOrders: of(quoteOrders, quoteOrders.quoteId, quotesOf),
      quoteMessages: of(quoteMessages, quoteMessages.quoteId, quotesOf),
      quoteFiles: of(
        quoteFiles,
        quoteFiles.messageId,
        sql`select ${quoteMessages.id} from ${quoteMessages} where ${quoteMessages.quoteId} in (${quotesOf})`,
      ),
      transactions: own(transactions, transactions.customerId),
      allocations: of(allocations, allocations.invoiceId, invoicesOf),
      jointPayments: own(jointPayments, jointPayments.customerId),
      paymentLinks: of(
        paymentLinks,
        paymentLinks.jointPaymentId,
        sql`select ${jointPayments.id} from ${jointPayments} where ${jointPayments.customerId} = ${id}`,
      ),
      methodLinks: own(methodLinks, methodLinks.customerId),
      creditEntries: own(creditEntries, creditEntries.customerId),
      payoutRequests: own(payoutRequests, payoutRequests.customerId),
      disputes: own(disputes, disputes.customerId),
      // What their bank has told with the money, and by what their payments are known.
      bankEntries: of(
        bankEntries,
        bankEntries.transactionId,
        sql`select ${transactions.id} from ${transactions} where ${transactions.customerId} = ${id}`,
      ),
      bankPayers: own(bankPayers, bankPayers.customerId),
    },
    support: {
      tickets: own(tickets, tickets.customerId),
      replies: of(ticketReplies, ticketReplies.ticketId, ticketsOf),
      fields: of(fieldValues, fieldValues.ticketId, ticketsOf),
      // What files are called and how large they are. The files themselves are not in it.
      attachments: of(attachments, attachments.replyId, repliesOf),
    },
    projects: {
      projects: own(projects, projects.customerId),
      tasks: of(projectTasks, projectTasks.projectId, projectsOf),
      messages: of(projectMessages, projectMessages.projectId, projectsOf),
      files: of(projectFiles, projectFiles.projectId, projectsOf),
    },
    mails: { mails: own(emailLogs, emailLogs.customerId) },
    activity: {
      activities: own(activities, activities.customerId),
      // When staff were in the account in the place of its customer.
      errands: own(errands, errands.customerId),
    },
  };
};

const Rows = Schema.Struct({ rows: Schema.Array(Schema.Unknown) });

const decodeRows = Schema.decodeUnknownEffect(Rows);

/** The rows of a table that are the customer's, each as an object of its columns. */
const rowsOf = Effect.fnUntraced(function* ({ mine, table }: Source) {
  const { stream } = yield* Database;
  const secrets = secretsOf(table);
  const [found] = yield* Stream.runCollect(
    stream(sql`select coalesce(jsonb_agg(to_jsonb(${table}) - ${sql.param(secrets)}::text[]), '[]'::jsonb) as rows
      from ${table} where ${mine}`),
  );
  return (yield* Effect.orDie(decodeRows(found))).rows;
});

/** The parts of what is kept about the customer as a file. Who asked for it is in the log. */
export const file = Effect.fn("CustomerData.file")(function* (query: DataQuery) {
  const { customer } = yield* Account;
  const { now, today } = yield* Office;
  const parts = partsOf(query);
  yield* auditAccount({ _tag: "CustomerDataExported", parts });
  const sources = sourcesOf(customer.id);
  const written = yield* Effect.forEach(parts, (part) =>
    Effect.map(
      Effect.forEach(Record.toEntries(sources[part]), ([name, source]) =>
        Effect.map(rowsOf(source), (rows) => [name, rows] as const),
      ),
      (each) => [part, Record.fromEntries(each)] as const,
    ),
  );
  const content = yield* Effect.orDie(
    Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))({
      customer: customer.id,
      written: DateTime.formatIso(now),
      parts: Record.fromEntries(written),
    }),
  );
  return {
    name: `${String.replace(/[^\p{L}\p{M}\p{N}._]+/gu, "-")(customer.name)}-${today}.json`,
    type: "application/json",
    content: new TextEncoder().encode(content),
  };
});
