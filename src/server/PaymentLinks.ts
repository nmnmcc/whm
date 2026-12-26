/**
 * Links with which somebody pays invoices of a customer without an account. Whoever has one sees these invoices and
 * pays them, and gets at nothing else of the customer.
 */
import { eq } from "drizzle-orm";
import { Array, Effect, Option, pipe, Predicate, Redacted, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import { isPaying } from "#domain/Hold";
import type { InvoiceId, JointPaymentId, UserId } from "#domain/Ids";
import { Related } from "#domain/Matter";
import { GatewayName } from "#domain/Modules";
import {
  type OpenLink,
  type PaymentLink,
  type PaymentLinkInput,
  type SharedCheckout,
  type SharedInvoice,
  SharedPayment,
  usualDays,
} from "#domain/PaymentLinks";
import type { StaffInvoiceGathering } from "#domain/Payments";

import { Actor } from "./Actor.ts";
import * as BankTransfers from "./BankTransfers.ts";
import * as Billing from "./Billing.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail, mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { requireProvenActor } from "./Logins.ts";
import type { Visitor } from "./modules/Gateway.ts";
import {
  Account,
  accountMoney,
  auditAccount,
  inquiry,
  Office,
  ofAccount,
  operation,
  withAccount,
} from "./Operation.ts";
import * as Payables from "./Payables.ts";
import * as Payments from "./Payments.ts";
import { ofPurchase, purchasesIn } from "./Purchases.ts";
import * as Tokens from "./security/Tokens.ts";
import { sharedPaymentPage } from "./Site.ts";

const { paymentLinks } = tables;

type Terms = Pick<PaymentLinkInput, "days" | "invoices" | "language" | "note" | "recipient">;

const namesOf = (invoices: ReadonlyArray<Ledger.Invoice>) => ({
  matters: Array.map(invoices, ({ id }) => Related.cases.Invoice.make({ id })),
  invoices: Payables.nameOf(invoices),
});

/** Makes a link to pay some invoices of the account, each of which can be paid now. */
const make = Effect.fnUntraced(function* ({ days, invoices: ids, ...terms }: Terms, senderId: UserId | null) {
  const writer = yield* Writer;
  const { now, today } = yield* Office;
  const id = yield* Payables.join({ invoices: ids });
  const invoices = yield* Payables.openOf(id);
  const { digest, token } = yield* Tokens.make;
  const until = CalendarDate.addDays(today, days);
  yield* writer.insert(paymentLinks).values({ ...terms, jointPaymentId: id, digest, until, senderId, createdAt: now });
  const amount = yield* accountMoney(Payables.balanceOf(invoices));
  const { recipient } = terms;
  yield* auditAccount({ _tag: "PaymentLinkMade", ...namesOf(invoices), amount, recipient, until });
  const { href: url } = yield* sharedPaymentPage(token);
  return { id, url, until } satisfies PaymentLink;
});

/** Has the customer make a link for whoever pays for them, who gets it in a mail if the customer says to whom. */
export const share = Effect.fn("PaymentLinks.share")(function* ({ isEnclosed, ...terms }: PaymentLinkInput) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const actor = yield* Actor;
  const { recipient } = terms;
  // Otherwise wsctl would ask anybody for money, for somebody who has come with any address.
  if (Predicate.isNotNull(recipient)) yield* requireProvenActor;
  if (terms.invoices.length > 1 && !settings.jointPayments) return yield* Ledger.refuse("joint_payments_disabled");
  // Each can send words of the customer to any address, so there are fewer of them than of anything else.
  yield* Limits.allow(["payment link", customer.id], { limit: 20, window: "1 day" });
  const link = yield* make(terms, actor._tag === "User" ? actor.id : null);
  if (Predicate.isNotNull(recipient)) {
    yield* mail(
      { _tag: "Payer", customerId: customer.id, language: terms.language, to: recipient },
      { _tag: "PaymentShared", linkId: link.id, link: Redacted.make(link.url), isEnclosed },
    );
  }
  return link;
});

/** Has staff ask for one payment of several invoices. Answers with a link that they can give to anybody. */
export const request = Effect.fn("PaymentLinks.request")(function* ({ announce, ...input }: StaffInvoiceGathering) {
  const { customer } = yield* Account;
  // The customer finds this one on the page of each invoice, and pays it with whatever is kept for them.
  const payableId = yield* Payables.gather(input);
  if (announce) yield* mailCustomer(customer.id, { _tag: "PaymentRequested", payableId });
  return yield* make({ ...input, days: usualDays, language: customer.language, note: "", recipient: null }, null);
});

/** The links with which an invoice of the account can still be paid, the latest first. */
export const openFor = Effect.fnUntraced(function* (invoiceId: InvoiceId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const found = yield* read.query.paymentLinks.findMany({
    columns: { jointPaymentId: true, recipient: true, until: true },
    where: { until: { gte: today }, jointPayment: { invoices: { id: invoiceId } } },
    orderBy: { jointPaymentId: "desc" },
  });
  return Array.map(found, ({ jointPaymentId: id, ...link }) => ({ id, ...link }) satisfies OpenLink);
});

/** Takes a link back. A payment that has begun with it goes on. */
export const withdraw = Effect.fn("PaymentLinks.withdraw")(function* (id: JointPaymentId) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.paymentLinks.findFirst({
    columns: { recipient: true },
    where: { jointPaymentId: id, jointPayment: { customerId: customer.id } },
  });
  if (found === undefined) return yield* new NotFound();
  yield* writer.delete(paymentLinks).where(eq(paymentLinks.jointPaymentId, id));
  const invoices = yield* Payables.invoicesOf(id, customer.id);
  return yield* auditAccount({ _tag: "PaymentLinkWithdrawn", ...namesOf(invoices), ...found });
});

/** The link that a token is of, as long as it is good. */
const find = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  return yield* read.query.paymentLinks.findFirst({
    where: { digest: { eq: yield* Tokens.digestOf(token) }, until: { gte: today } },
    with: { jointPayment: { columns: { customerId: true } }, sender: { columns: { name: true } } },
  });
});

const linkOf = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const found = yield* find(token);
  return found === undefined ? yield* Ledger.refuse("link_expired") : found;
});

const over = SharedPayment.cases.Over.make({});

/** What is paid with a link, and by whom. */
const subjectOf = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { jointPayment, jointPaymentId: id, language, receiptTo } = yield* inquiry(linkOf(token));
  return { ...jointPayment, id, link: { token, language, email: receiptTo } } satisfies Payments.Subject;
});

/** What somebody sees who has a link. */
export const view = Effect.fn("PaymentLinks.view")(function* (token: Redacted.Redacted) {
  const link = yield* find(token);
  if (link === undefined) return over;
  const { createdAt: at, jointPayment, jointPaymentId: id, note, recipient, sender, until } = link;
  const { customerId } = jointPayment;
  return yield* ofAccount(customerId)(
    Effect.gen(function* () {
      const { read } = yield* Database;
      const { currency, customer } = yield* Account;
      const invoices = yield* read.query.invoices.findMany({
        where: { customerId, jointPayments: { id } },
        with: {
          items: { ...ofPurchase, columns: { ...ofPurchase.columns, amount: true, taxable: true } },
        },
        orderBy: { dueOn: "asc", id: "asc" },
      });
      const unpaid = Array.filter(invoices, ({ status }) => status === "unpaid");
      const named = { customer: customer.name };
      if (!Array.isReadonlyArrayNonEmpty(unpaid)) {
        const paid = Array.filter(invoices, ({ status }) => status === "paid");
        return Array.isReadonlyArrayNonEmpty(paid)
          ? ({ _tag: "Paid", ...named, numbers: Array.map(paid, Ledger.nameOf) } satisfies SharedPayment)
          : over;
      }
      const open = Array.filter(unpaid, ({ hold }) => !isPaying(hold?._tag));
      const balance = yield* accountMoney(Payables.balanceOf(unpaid));
      const ways = Array.isReadonlyArrayEmpty(open)
        ? null
        : yield* Billing.offered(yield* Payments.waysForOthers, customer, id, open, {
            ...balance,
            amount: Payables.balanceOf(open),
          });
      return {
        _tag: "Open",
        id,
        ...named,
        until,
        recipient,
        note: note === "" ? null : { from: sender?.name ?? customer.name, at, text: note },
        invoices: Array.map(unpaid, (invoice): SharedInvoice => ({
          id: invoice.id,
          number: Ledger.nameOf(invoice),
          about: purchasesIn(customerId, invoice.items),
          dueOn: invoice.dueOn,
          balance: { amount: Ledger.balanceOf(invoice), currency },
          einvoice: invoice.electronic?.format ?? null,
        })),
        balance,
        shares: yield* Billing.sharesOf(unpaid),
        ways,
        transfer: pipe(
          Array.findFirst(unpaid, ({ hold }) =>
            hold?._tag === "Transfer" ? Option.some(hold.gateway) : Option.none(),
          ),
          Option.map((name) => GatewayName.make(name)),
          Option.getOrNull,
        ),
      } satisfies SharedPayment;
    }),
  );
});

/** Begins a payment with a link, and keeps where its receipt goes. */
export const checkout = Effect.fn("PaymentLinks.checkout")(function* (
  token: Redacted.Redacted,
  { email, gateway }: SharedCheckout,
  visitor: Visitor,
) {
  const subject = yield* subjectOf(token);
  const begun = yield* Payments.checkout({ ...subject, link: { ...subject.link, email } }, gateway, visitor);
  yield* operation(
    Writer.use((writer) =>
      writer.update(paymentLinks).set({ receiptTo: email }).where(eq(paymentLinks.jointPaymentId, subject.id)),
    ),
  );
  return begun;
});

/** Finishes a payment when somebody comes back from the provider, and answers why it is not paid, if it is not. */
export const returned = Effect.fn("PaymentLinks.returned")(function* (
  token: Redacted.Redacted,
  gateway: GatewayName,
  parameters: Readonly<Record<string, string>>,
) {
  return yield* Payments.cameBack(yield* subjectOf(token), gateway, parameters);
});

/** Whether what somebody pays by a code is paid. */
export const scanned = Effect.fn("PaymentLinks.scanned")(function* (token: Redacted.Redacted, gateway: GatewayName) {
  return yield* Payments.scanned(yield* subjectOf(token), gateway);
});

/** Where somebody sends the money who pays by transfer. */
export const transfer = Effect.fn("PaymentLinks.transfer")(function* (token: Redacted.Redacted, gateway: GatewayName) {
  const { jointPayment, jointPaymentId: id } = yield* linkOf(token);
  return yield* ofAccount(jointPayment.customerId)(BankTransfers.view(id, gateway));
});

/** Leaves the invoices alone for some days, as whoever pays says that the money is on its way. */
export const announceTransfer = Effect.fn("PaymentLinks.announceTransfer")(function* (
  token: Redacted.Redacted,
  gateway: GatewayName,
) {
  const { jointPayment, jointPaymentId: id } = yield* linkOf(token);
  return yield* withAccount(jointPayment.customerId)(BankTransfers.announce(id, gateway));
});

/** The invoices that a link still is for, with the account whose they are. Only their files can be had with it. */
export const invoicesOf = Effect.fn("PaymentLinks.invoicesOf")(function* (token: Redacted.Redacted) {
  const { jointPayment, jointPaymentId } = yield* linkOf(token);
  const { customerId } = jointPayment;
  const invoices = Array.filter(
    yield* Payables.invoicesOf(jointPaymentId, customerId),
    ({ status }) => status === "unpaid",
  );
  if (!Array.isReadonlyArrayNonEmpty(invoices)) return yield* Ledger.refuse("link_expired");
  return { customerId, ids: Array.map(invoices, Struct.get("id")) };
});

/** Sends the receipts for an invoice to those who began to pay it with a link, once all that the link is for is paid. */
export const settled = Effect.fn("PaymentLinks.settled")(function* (invoiceId: InvoiceId) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const found = yield* read.query.paymentLinks.findMany({
    columns: { jointPaymentId: true, receiptTo: true, language: true },
    where: { receiptTo: { isNotNull: true }, jointPayment: { invoices: { id: invoiceId } } },
    with: { jointPayment: { with: { invoices: { columns: { status: true } } } } },
  });
  for (const { jointPayment, jointPaymentId: linkId, language, receiptTo } of found) {
    const isOpen = Array.some(jointPayment.invoices, ({ status }) => status === "unpaid");
    if (isOpen || receiptTo === null) continue;
    const { customerId } = jointPayment;
    yield* mail({ _tag: "Payer", customerId, language, to: receiptTo }, { _tag: "SharedPaid", linkId });
    yield* writer.update(paymentLinks).set({ receiptTo: null }).where(eq(paymentLinks.jointPaymentId, linkId));
  }
});
