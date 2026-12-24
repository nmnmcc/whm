/** What comes next by itself: the invoices that will be issued, and what is charged or due. */
import type { Html } from "effect/ui/html";

import { Day } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { Scheduled } from "#domain/Invoices";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "../../routes.ts";
import { kindOf, nameOf, pageOf } from "../renewals/Name.ts";
import { Charged } from "./Charged.ts";

export const ScheduledTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  entries: ReadonlyArray<Scheduled>,
) => {
  const { format, messages } = words;
  const { invoice, invoices: own, owed } = texts.billing;
  return Table(h, words, {
    rows: entries,
    key: ({ about, day, step }) => `${step} ${day} ${about._tag === "Invoice" ? about.id : about.what.id}`,
    empty: { add: null },
    columns: [
      { name: messages.document.day, cell: ({ day }) => Day(h, words, day) },
      { name: own.step, cell: ({ step }) => own.steps[step] },
      {
        name: owed.contents,
        cell: ({ about }) =>
          about._tag === "Invoice"
            ? h.a
                .attr("href", CustomerRoute.Invoice.href({ params: { id: about.id } }))
                .children(invoice.title(about.number ?? ""))
            : h.div(
                h.a.attr("href", pageOf(about.what)).children(nameOf(words, about.what)),
                h.div.class("small faint").children(kindOf(words, texts, about.what)),
              ),
      },
      {
        name: messages.common.payMethods.method,
        cell: ({ day, method }) => method !== null && Charged(h, words, method, day),
      },
      { name: messages.document.amount, cell: ({ amount }) => format.money(amount), isNumber: true },
    ],
  });
};
