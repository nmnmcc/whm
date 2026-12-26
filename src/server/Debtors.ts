/** Customers who are late with their payments, and the reminders that staff send them. */
import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { ofInstant } from "#domain/CalendarDate";
import {
  type Debtor,
  type DebtorFilter,
  DebtorOrder,
  type InvoiceContent,
  type LastMail,
  mostOverdue,
  type Reminder,
} from "#domain/Debtors";
import { isPaying, isRemindable } from "#domain/Hold";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import type { MessageName } from "#domain/Message";
import { size } from "#domain/Page";

import * as Ahead from "./Ahead.ts";
import * as Consequences from "./Consequences.ts";
import { Database } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import * as Holds from "./Holds.ts";
import * as InvoiceList from "./InvoiceList.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Mergers from "./Mergers.ts";
import { Account, accountMoney, auditAccount, customerOf, Office, operation, withAccount } from "./Operation.ts";
import * as Payables from "./Payables.ts";
import * as Payments from "./Payments.ts";
import { itemName, ofProduct } from "./Reference.ts";
import * as Several from "./Several.ts";
import * as Ways from "./Ways.ts";

const { currencies, customers, emailLogs, invoices } = tables;

/** What each invoice is for. What several lines are for is told once. */
const contentsOf = Effect.fnUntraced(function* (ids: ReadonlyArray<InvoiceId>) {
  const { read } = yield* Database;
  const items = yield* read.query.invoiceItems.findMany({
    where: { invoiceId: { in: [...ids] }, standing: "billed" },
    columns: { invoiceId: true, description: true },
    with: {
      service: { columns: { custom: true }, with: { product: ofProduct } },
      domain: { columns: { name: true } },
    },
    orderBy: { id: "asc" },
  });
  return Record.map(
    Array.groupBy(items, ({ invoiceId }) => invoiceId),
    (lines) =>
      Array.dedupe(
        Array.map(lines, ({ description, domain, service }): InvoiceContent => {
          if (service !== null) return { _tag: "Service", name: itemName(service) };
          return domain === null ? { _tag: "Other", description } : { _tag: "Domain", name: domain.name };
        }),
      ),
  );
});

/** The mails that say what is to be paid. */
const told = {
  InvoiceCreated: "invoice",
  InvoiceReminder: "reminder",
  PaymentReminder: "reminder",
  InvoiceOverdue: "notice",
} as const satisfies Partial<Record<MessageName, LastMail["what"]>>;

/** The latest of these mails that went out about each invoice. */
const lastMails = Effect.fnUntraced(function* (owners: ReadonlyArray<CustomerId>, ids: ReadonlyArray<InvoiceId>) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const name = sql<string>`name`;
  const found = yield* read
    .selectDistinctOn([name], { id: name, message: emailLogs.message, sentAt: emailLogs.sentAt })
    .from(emailLogs)
    .crossJoin(sql`lateral jsonb_array_elements_text(${emailLogs.names}) as name`)
    .where(
      and(
        inArray(emailLogs.customerId, [...owners]),
        inArray(emailLogs.message, Struct.keys(told)),
        inArray(name, [...ids]),
        sql`${emailLogs.sentAt} is not null`,
      ),
    )
    .orderBy(name, sql`${emailLogs.id} desc`);
  return HashMap.fromIterable(
    Array.flatMap(found, ({ id, message, sentAt }): ReadonlyArray<readonly [string, LastMail]> => {
      const what = Record.get<string, LastMail["what"]>(told, message);
      return sentAt === null || Option.isNone(what)
        ? []
        : [[id, { what: what.value, on: ofInstant(DateTime.setZone(sentAt, settings.timeZone)) }]];
    }),
  );
});

/** The invoices of some customers that match, for each as many as are shown. */
const overdueOf = Effect.fnUntraced(function* (owners: ReadonlyArray<CustomerId>, filter: DebtorFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { overdue } = InvoiceList.shelves(today);
  const ranked = read
    .select({
      id: invoices.id,
      rank: sql<number>`row_number() over (partition by ${invoices.customerId} order by ${invoices.dueOn}, ${invoices.id})`.as(
        "rank",
      ),
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(and(inArray(invoices.customerId, [...owners]), overdue, yield* InvoiceList.meant(filter)))
    .as("ranked");
  const shown = read.select({ id: ranked.id }).from(ranked).where(lte(ranked.rank, mostOverdue));
  const found = yield* (yield* InvoiceList.lines(sql<string>`''`))
    .where(inArray(invoices.id, shown))
    .orderBy(invoices.dueOn, invoices.id);
  const entries = yield* InvoiceList.written(found);
  const ids = Array.map(entries, Struct.get("id"));
  const contents = yield* contentsOf(ids);
  const mails = yield* lastMails(owners, ids);
  return Array.groupBy(
    Array.map(entries, (entry) => ({
      ...entry,
      contents: Option.getOrElse(Record.get(contents, entry.id), () => []),
      last: Option.getOrNull(HashMap.get(mails, entry.id)),
    })),
    ({ customer }) => customer.id,
  );
});

/** The customers whose overdue invoices match, beginning with whoever has been late for longest. */
export const list = Effect.fn("Debtors.list")(function* (filter: DebtorFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const debts = read
    .select({
      customerId: invoices.customerId,
      since: sql`min(${invoices.dueOn})`.as("since"),
      worth: sql`sum(${InvoiceList.worth(InvoiceList.open)})`.as("worth"),
      count: sql<number>`count(*)::int`.as("count"),
      owed: sql`sum(${InvoiceList.open})`.mapWith(invoices.payable).as("owed"),
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(and(InvoiceList.shelves(today).overdue, yield* InvoiceList.meant(filter)))
    .groupBy(invoices.customerId)
    .as("debts");
  const order = ordered(DebtorOrder, filter, debts.customerId, {
    dueOn: InvoiceList.dayNumber(debts.since),
    balance: debts.worth,
  });
  const { entries: found, next } = order.partOf(
    yield* read
      .select({ id: debts.customerId, count: debts.count, owed: debts.owed, place: order.place })
      .from(debts)
      .where(order.where)
      .orderBy(...order.orderBy)
      .limit(size + 1),
  );
  const ids = Array.map(found, Struct.get("id"));
  const owners = yield* read.query.customers.findMany({
    where: { id: { in: ids } },
    with: { group: { columns: { name: true, hue: true } }, money: true, payMethods: Payments.inTurn },
  });
  const inUse = yield* Ways.inUse;
  const overdue = yield* overdueOf(ids, filter);
  const pays = yield* Mergers.payingAmong(ids);
  return {
    entries: Array.flatMap(found, ({ count, id, owed }): ReadonlyArray<Debtor> =>
      Array.flatMap(owners, ({ group, money: { code, decimals }, payMethods, ...stored }) => {
        // They owe it for several invoices, each of which is charged by itself. The oldest comes first.
        const due = { payer: stored, gateway: null, amount: Amount.zero };
        const oldest = Record.get(overdue, id).pipe(
          Option.map(([first]) => first.id),
          Option.getOrNull,
        );
        const kept = Array.filter(payMethods, (method) => pays(id, method.id, oldest));
        const owner = stored.id === id ? customerOf(stored) : undefined;
        return owner === undefined
          ? []
          : [
              {
                customer: { id, name: owner.name, group },
                email: owner.email,
                way: Ahead.wayOf(Payments.methodsAmong(kept, due, inUse, today)[0], null, today),
                count,
                owed: { amount: owed, currency: { code, decimals } },
                invoices: Option.getOrElse(Record.get(overdue, id), () => []),
              },
            ];
      }),
    ),
    next,
  };
});

/** Refuses to remind of what is settled, is being paid, or is left alone for another reason than a day that was named. */
const refuseClosed = ({ hold, status }: Ledger.Invoice) => {
  if (status !== "unpaid") return Ledger.refuse("invoice_not_unpaid");
  if (isPaying(hold?._tag)) return Ledger.refuse("payment_under_way");
  return isRemindable(hold?._tag) ? Effect.void : Ledger.refuse("invoice_on_hold");
};

/** Reminds the customer of some of their invoices in one mail, and gives them time until the day that they have named. */
const remind = Effect.fn("Debtors.remind")(function* (
  ids: Array.NonEmptyReadonlyArray<InvoiceId>,
  { hasLink, isEnclosed, until }: Reminder,
) {
  const { customer } = yield* Account;
  const found = yield* Effect.forEach(ids, Ledger.invoiceOf);
  yield* Effect.forEach(found, refuseClosed, { discard: true });
  if (until !== null) yield* Effect.forEach(found, (invoice) => Holds.promise(invoice, until), { discard: true });
  const [only, ...others] = ids;
  const together = Array.isReadonlyArrayEmpty(others) ? Effect.succeed(only) : Payables.gather({ invoices: ids });
  yield* mailCustomer(customer.id, {
    _tag: "PaymentReminder",
    invoices: ids,
    payableId: hasLink ? yield* together : null,
    isEnclosed,
  });
  const amount = yield* accountMoney(Payables.balanceOf(found));
  return yield* auditAccount({ _tag: "PaymentReminded", invoices: Payables.nameOf(found), amount });
});

/** Whose invoices some are. */
const ownersOf = Effect.fnUntraced(function* (ids: ReadonlyArray<InvoiceId>) {
  const { read } = yield* Database;
  const found = yield* read
    .select({ id: invoices.id, customerId: invoices.customerId })
    .from(invoices)
    .where(inArray(invoices.id, [...ids]))
    .orderBy(invoices.dueOn, invoices.id)
    .pipe(Effect.orDie);
  return Array.map(Record.toEntries(Array.groupBy(found, ({ customerId }) => customerId)), ([id, own]) => ({
    id,
    invoices: Array.map(own, Struct.get("id")),
  }));
});

/** Reminds the customers of some invoices, each in one mail. Answers the invoices of those who were not reminded. */
export const send = Effect.fn("Debtors.send")(function* (ids: ReadonlyArray<InvoiceId>, reminder: Reminder) {
  const owners = yield* ownersOf(ids);
  const refused = yield* Several.each(owners, ({ id, invoices: own }) =>
    operation(withAccount(id)(remind(own, reminder))),
  );
  return Array.flatMap(refused, ({ id: { invoices: own }, ...why }) => Array.map(own, (id) => ({ id, ...why })));
});

/** What such reminders would bring with them. */
export const foresee = Effect.fn("Debtors.foresee")(function* (ids: ReadonlyArray<InvoiceId>, reminder: Reminder) {
  const found = yield* Effect.forEach(
    yield* ownersOf(ids),
    ({ id, invoices: own }) => Consequences.foreseen([id], withAccount(id)(remind(own, reminder))),
    { concurrency: 4 },
  );
  return Consequences.together(found);
});
