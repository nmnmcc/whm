/** What is to be paid: until when, by what it is charged, and what is suspended if nobody pays. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Day, Status } from "#components/Show";
import { HoldBadge } from "#components/Status";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import type { Owed, OwedInvoice } from "#domain/Invoices";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { purchasesName } from "#localization/Purchases";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Charged } from "./Charged.ts";

export class GetOwed extends UiHttpApi.QueryService<GetOwed>()("customer/GetOwed", {
  ...queries,
  group: "billing",
  endpoint: "owed",
}) {}

export const isLate = ({ today }: Pick<Wording, "today">, { dueOn }: Pick<OwedInvoice, "dueOn">): boolean =>
  CalendarDate.isBefore(dueOn, today);

/** Nobody pays again while a payment is under way. */
const isPayable = ({ hold }: OwedInvoice): boolean => hold !== "Payment";

const payLink = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  { billing: { invoices } }: CustomerTexts,
  invoice: OwedInvoice,
) => {
  const { id, number } = invoice;
  return (
    isPayable(invoice) &&
    h.strong(
      h.a
        .attrs({
          href: CustomerRoute.Invoice.href({ params: { id } }),
          "aria-label": common.about(invoices.pay, number ?? ""),
        })
        .children(invoices.pay),
    )
  );
};

/** The way to pay all at once, where there are several. */
export const PayAll = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { billing: { invoice } }: CustomerTexts,
  { balance, invoices }: Owed,
) =>
  Array.countBy(invoices, isPayable) > 1 &&
  h.strong(h.a.attr("href", CustomerRoute.GatherInvoices.href()).children(invoice.payAmount(format.money(balance))));

const numberLink = <M>(h: Html.H<M>, { id, number }: OwedInvoice) =>
  h.a
    .class("number")
    .attr("href", CustomerRoute.Invoice.href({ params: { id } }))
    .children(number);

/** The unpaid invoices with all that there is to know of them. */
export const OwedTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  invoices: ReadonlyArray<OwedInvoice>,
) => {
  const { format, messages } = words;
  const { owed: own, invoices: listed } = texts.billing;
  const state = (invoice: OwedInvoice) =>
    invoice.hold !== null
      ? HoldBadge(h, words, invoice.hold)
      : isLate(words, invoice)
        ? Status(h, "bad", own.late(format.count(CalendarDate.daysUntil(invoice.dueOn, words.today))))
        : Status(h, "warn", messages.vocabulary.invoiceStatus.unpaid);
  return Table(h, words, {
    rows: invoices,
    key: ({ id }) => id,
    empty: { text: own.empty, add: null },
    columns: [
      { name: own.number, cell: (invoice) => numberLink(h, invoice) },
      { name: own.contents, cell: ({ about }) => purchasesName(words, about) },
      { name: own.due, cell: ({ dueOn }) => Day(h, words, dueOn) },
      { name: listed.status, cell: state },
      { name: own.charge, cell: ({ charge }) => charge !== null && Charged(h, words, charge.method, charge.day) },
      {
        name: own.suspension,
        cell: ({ suspendsOn }) => suspendsOn !== null && Day(h, words, suspendsOn),
      },
      { name: messages.document.amount, cell: ({ balance }) => format.money(balance), isNumber: true },
      { name: null, cell: (invoice) => payLink(h, words, texts, invoice) },
    ],
  });
};

/** The same in half of the page, for invoices of which none is late. */
export const OwedBrief = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  invoices: ReadonlyArray<OwedInvoice>,
) => {
  const { format, messages } = words;
  const own = texts.billing.owed;
  return Table(h, words, {
    rows: invoices,
    key: ({ id }) => id,
    empty: { text: own.empty, add: null },
    columns: [
      { name: own.number, cell: (invoice) => numberLink(h, invoice) },
      { name: own.due, cell: ({ dueOn }) => Day(h, words, dueOn) },
      { name: own.charge, cell: ({ charge }) => charge !== null && Charged(h, words, charge.method, charge.day) },
      { name: messages.document.amount, cell: ({ balance }) => format.money(balance), isNumber: true },
      { name: null, cell: (invoice) => payLink(h, words, texts, invoice) },
    ],
  });
};

/** Whether any of what is owed is late. */
export const areLate = (words: Pick<Wording, "today">, invoices: ReadonlyArray<OwedInvoice>): boolean =>
  Array.some(invoices, (invoice) => isLate(words, invoice));
