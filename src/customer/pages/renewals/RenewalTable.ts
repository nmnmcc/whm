/** What is paid for again and again, one thing in each row, with what pays for it now. */
import type { Html } from "effect/ui/html";

import { Day, type Nothing } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import { monthsOf } from "#domain/Cycle";
import type { OutlookEntry, Renewing } from "#domain/Renewals";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "../../routes.ts";
import { Charged } from "../billing/Charged.ts";
import { payLink } from "../billing/PayLink.ts";
import { AutoRenewal } from "./AutoRenewal.ts";
import { kindOf, nameOf, pageOf } from "./Name.ts";

const monthsIn = (what: Renewing): number => (what._tag === "Domain" ? what.years * 12 : monthsOf(what.cycle));

export const RenewalTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  session: CustomerSession,
  entries: ReadonlyArray<OutlookEntry>,
  empty: Nothing,
) => {
  const { format, messages } = words;
  const { renewals: own } = texts;
  const { document } = messages;

  /** What is invoiced waits for its payment, and anything else can be paid for before that. */
  const paying = ({ invoice, isAhead, what }: OutlookEntry) => {
    const link = (label: string, href: string) =>
      h.a.attrs({ href, "aria-label": messages.common.about(label, nameOf(words, what)) }).children(label);
    return invoice !== null
      ? mayAccess(session, "billing") && link(texts.billing.invoices.pay, payLink(invoice.id))
      : isAhead &&
          mayAccess(session, "orders") &&
          link(texts.products.renew, CustomerRoute.Renewals.href({ search: { renew: [what.id] } }));
  };

  return Table(h, words, {
    rows: entries,
    key: ({ what }) => what.id,
    empty,
    columns: [
      {
        name: own.product,
        cell: ({ what }) =>
          h.div(
            h.a.attr("href", pageOf(what)).children(nameOf(words, what)),
            h.div.class("small faint").children(kindOf(words, texts, what)),
          ),
      },
      { name: texts.domains.renewals.term, cell: ({ what }) => format.months(monthsIn(what)) },
      { name: own.day, cell: ({ day }) => Day(h, words, day) },
      {
        name: messages.common.payMethods.method,
        cell: ({ day, method }) => method !== null && Charged(h, words, method, day),
      },
      { name: own.automatic, cell: (entry) => AutoRenewal(h, words, texts, session, entry, true) },
      { name: document.amount, cell: ({ price }) => format.money(price), isNumber: true },
      { name: null, cell: paying },
    ],
  });
};
