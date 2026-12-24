/** What comes next by itself: the invoices that will be issued, and what is charged or due. */
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Day } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { Scheduled } from "#domain/Invoices";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { kindOf, nameOf, pageOf } from "../renewals/Name.ts";
import { Charged } from "./Charged.ts";

export class ListScheduled extends UiHttpApi.QueryService<ListScheduled>()("customer/ListScheduled", {
  ...queries,
  group: "billing",
  endpoint: "scheduled",
}) {}

const keyOf = ({ about, day, step }: Scheduled): string =>
  `${step} ${day} ${about._tag === "Invoice" ? about.id : about.what.id}`;

const columnsOf = <M>(h: Html.H<M>, words: Wording, texts: CustomerTexts) => {
  const { format, messages } = words;
  const { invoice, invoices, owed } = texts.billing;
  return {
    day: { name: messages.document.day, cell: ({ day }: Scheduled) => Day(h, words, day) },
    step: { name: invoices.step, cell: ({ step }: Scheduled) => invoices.steps[step] },
    contents: {
      name: owed.contents,
      cell: ({ about }: Scheduled) =>
        about._tag === "Invoice"
          ? h.a
              .attr("href", CustomerRoute.Invoice.href({ params: { id: about.id } }))
              .children(invoice.title(about.number ?? ""))
          : h.div(
              h.a.attr("href", pageOf(about.what)).children(nameOf(words, about.what)),
              h.div.class("small faint").children(kindOf(words, texts, about.what)),
            ),
    },
    method: {
      name: messages.common.payMethods.method,
      cell: ({ day, method }: Scheduled) => method !== null && Charged(h, words, method, day),
    },
    amount: { name: messages.document.amount, cell: ({ amount }: Scheduled) => format.money(amount), isNumber: true },
  };
};

/** All that comes. */
export const ScheduledTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  rows: ReadonlyArray<Scheduled>,
) => {
  const { amount, contents, day, method, step } = columnsOf(h, words, texts);
  return Table(h, words, { rows, key: keyOf, empty: { add: null }, columns: [day, step, contents, method, amount] });
};

/** Only what is charged, and to what. */
export const ChargesTable = <M>(h: Html.H<M>, words: Wording, texts: CustomerTexts, rows: ReadonlyArray<Scheduled>) => {
  const { amount, contents, day, method } = columnsOf(h, words, texts);
  return Table(h, words, { rows, key: keyOf, empty: { add: null }, columns: [day, contents, method, amount] });
};

/** What is charged to one and the same method, which is named above it. */
export const OneMethodTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  rows: ReadonlyArray<Scheduled>,
) => {
  const { amount, contents, day } = columnsOf(h, words, texts);
  return Table(h, words, { rows, key: keyOf, empty: { add: null }, columns: [day, contents, amount] });
};
