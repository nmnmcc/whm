/**
 * What customers pay: an invoice, or several at once. A joint payment is no
 * document, and nobody owes it. It only says for which invoices one payment
 * is, each of which gets its part.
 */
import { Array, Effect, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { NotFound } from "#domain/Errors";
import { isPaying } from "#domain/Hold";
import { type CustomerId, InvoiceId, JointPaymentId, type OrderId, type PayableId } from "#domain/Ids";
import type { InvoiceGathering } from "#domain/Payments";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import type { Concern } from "./Modules.ts";
import { Account, accountMoney, asked, auditAccount, first, inquiry, known, Office } from "./Operation.ts";
import { invoicePage, jointPaymentPage, orderPage, Within } from "./Site.ts";

const paidWith = (id: PayableId) => ({
  OR: [{ id: InvoiceId.make(id) }, { jointPayments: { id: JointPaymentId.make(id) } }],
});

/** Whose it is, for whoever may see those of every customer. */
export const ownerOf = (id: PayableId) =>
  Database.use(({ read }) =>
    read.query.invoices.findFirst({ where: paidWith(id), columns: { customerId: true } }),
  ).pipe(asked, inquiry, Effect.map(Struct.get("customerId")));

/** What a payment is about: whose it is, and all invoices that it is for. */
export const concernOf = Effect.fn("Payables.concernOf")(function* (id: PayableId) {
  const { read } = yield* Database;
  const found = yield* read.query.invoices.findMany({ where: paidWith(id), columns: { id: true, customerId: true } });
  return {
    customerId: found[0]?.customerId ?? null,
    matters: Array.map(found, ({ id: invoiceId }) => ({ _tag: "Invoice", id: invoiceId })),
  } satisfies Concern;
}, inquiry);

/** The invoices of the account that are paid with it, beginning with the one that is due first. */
export const invoicesOf = Effect.fn("Payables.invoicesOf")(function* (id: PayableId, customerId: CustomerId) {
  const { read } = yield* Database;
  const found = yield* read.query.invoices.findMany({
    where: { customerId, ...paidWith(id) },
    with: Ledger.withLines,
    orderBy: { dueOn: "asc", id: "asc" },
  });
  return Array.isReadonlyArrayNonEmpty(found) ? found : yield* new NotFound();
});

/** Whether an invoice can be paid now. Nobody pays again while another payment is under way. */
export const isOpen = ({ hold, status }: Pick<Ledger.Invoice, "hold" | "status">): boolean =>
  status === "unpaid" && !isPaying(hold?._tag);

/** Those that can be paid now. */
export const openOf = Effect.fn("Payables.openOf")(function* (id: PayableId) {
  const { customer } = yield* Account;
  const invoices = yield* invoicesOf(id, customer.id);
  const open = Array.filter(invoices, isOpen);
  if (Array.isReadonlyArrayNonEmpty(open)) return open;
  const isUnderWay = Array.some(invoices, ({ status }) => status === "unpaid");
  return yield* Ledger.refuse(isUnderWay ? "payment_under_way" : "invoice_not_unpaid");
});

export const balanceOf = (invoices: ReadonlyArray<Parameters<typeof Ledger.balanceOf>[0]>): Amount.Amount =>
  Amount.sumAll(Array.map(invoices, Ledger.balanceOf));

/** As much as fits into what a bank or a processor keeps with a payment. */
const longest = 100;

/** The numbers of the invoices, as one payment for them is called. */
export const nameOf = (invoices: ReadonlyArray<Parameters<typeof Ledger.nameOf>[0]>): string => {
  const names = Array.map(invoices, Ledger.nameOf);
  const lengths = Array.drop(
    Array.scan(names, 0, (length, name) => length + name.length + 2),
    1,
  );
  const fitting = Array.takeWhile(lengths, (length) => length <= longest);
  return Array.join([...Array.take(names, fitting.length), ...(fitting.length < names.length ? ["…"] : [])], ", ");
};

/** What is paid, and the order that it is the first payment of, if whoever pays goes on with that. */
export interface Payment {
  readonly id: PayableId;
  readonly order?: OrderId | undefined;
}

/** The first payment of an order. */
export const ofOrder = Effect.fn("Payables.ofOrder")(function* (order: OrderId) {
  const { read } = yield* Database;
  const { invoiceId: id } = yield* asked(
    read.query.orders.findFirst({ where: { id: order }, columns: { invoiceId: true } }),
  );
  return id === null ? yield* new NotFound() : { id, order };
}, inquiry);

/** The page where the customer pays it, and goes on when it is paid. */
export const pageOf = Effect.fn("Payables.pageOf")(function* ({ id, order }: Payment) {
  const { read } = yield* Database;
  const columns = { id: true, customerId: true } as const;
  const invoice = yield* read.query.invoices.findFirst({ where: { id: InvoiceId.make(id) }, columns });
  if (invoice !== undefined) {
    const page = order === undefined ? invoicePage(invoice.id) : orderPage(order);
    return yield* Effect.provideService(page, Within, invoice.customerId);
  }
  const joint = yield* asked(read.query.jointPayments.findFirst({ where: { id: JointPaymentId.make(id) }, columns }));
  return yield* Effect.provideService(jointPaymentPage(joint.id), Within, joint.customerId);
});

/** Makes one payment of some unpaid invoices of the account. */
export const join = Effect.fn("Payables.join")(function* ({ invoices: ids }: InvoiceGathering) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const invoices = yield* Effect.forEach(ids, Ledger.invoiceOf);
  if (!Array.every(invoices, ({ status }) => status === "unpaid")) return yield* Ledger.refuse("invoice_not_unpaid");
  const { id } = yield* known(
    first(
      writer
        .insert(tables.jointPayments)
        .values({ customerId: customer.id })
        .returning({ id: tables.jointPayments.id }),
    ),
  );
  yield* writer
    .insert(tables.jointPaymentInvoices)
    .values(Array.map(ids, (invoiceId) => ({ jointPaymentId: id, invoiceId })));
  return id;
});

/** Has the customer pay several unpaid invoices at once. */
export const gather = Effect.fn("Payables.gather")(function* (input: InvoiceGathering) {
  const { customer } = yield* Account;
  const id = yield* join(input);
  const invoices = yield* invoicesOf(id, customer.id);
  const amount = yield* accountMoney(balanceOf(invoices));
  yield* auditAccount({ _tag: "InvoicesGathered", invoices: nameOf(invoices), amount });
  return id;
});

/** Lets the customer themselves pay several invoices at once, if the operator wants that. */
export const gatherOwn = Effect.fn("Payables.gatherOwn")(function* (input: InvoiceGathering) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (!settings.jointPayments) return yield* Ledger.refuse("joint_payments_disabled");
  yield* Limits.allow(["joint payment", customer.id], { limit: 30, window: "1 hour" });
  return yield* gather(input);
});
