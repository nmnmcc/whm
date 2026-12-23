/** The websites and services of the customer: each with its plan, how it does, and the way into its panel. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Day, type Nothing } from "#components/Show";
import { CertificateBadge, ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { OwnServiceEntry } from "#domain/Services";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { counted } from "#localization/Counted";

import { CustomerRoute } from "../../routes.ts";
import { OpenPanel } from "./Access.ts";

export const OwnTable = <M>(
  h: Html.H<M>,
  words: Wording,
  { home: own, services, store }: CustomerTexts,
  entries: ReadonlyArray<OwnServiceEntry>,
  empty: Nothing,
) => {
  const { format, translate } = words;
  const product = ({ product: name, quantity }: OwnServiceEntry) => counted(words, translate(name), quantity);
  const bytesOf = (megabytes: number) => format.fileSize(megabytes * 2 ** 20);

  const space = ({ space: used }: OwnServiceEntry) =>
    used === null
      ? null
      : used.limitMegabytes === null
        ? bytesOf(used.usedMegabytes)
        : services.panel.of(bytesOf(used.usedMegabytes), bytesOf(used.limitMegabytes));

  const certificate = ({ certificate: shown }: OwnServiceEntry) =>
    shown === null
      ? null
      : shown.state === "valid" && shown.validUntil !== null
        ? Day(h, words, format.dayOf(shown.validUntil))
        : CertificateBadge(h, words, shown.state);

  return Table(h, words, {
    rows: entries,
    key: ({ id }) => id,
    empty,
    columns: [
      {
        name: Array.every(entries, ({ isWebsite }) => isWebsite) ? own.website : own.product,
        cell: (entry) =>
          h.a
            .attr("href", CustomerRoute.Service.href({ params: { id: entry.id } }))
            .children(entry.domain === null ? product(entry) : format.host(entry.domain)),
      },
      {
        name: own.plan,
        cell: (entry) =>
          format.list([...(entry.domain === null ? [] : [product(entry)]), ...Array.map(entry.addons, translate)]),
      },
      { name: own.space, cell: space },
      { name: own.certificate, cell: certificate },
      {
        name: own.renewal,
        cell: ({ cancellation, nextDue }) =>
          nextDue !== null && (cancellation === null ? Day(h, words, nextDue) : own.endsOn(format.day(nextDue))),
      },
      { name: services.list.status, cell: ({ status }) => ServiceBadge(h, words, status) },
      {
        name: services.list.price,
        cell: ({ cycle, prices }) =>
          h.div(
            ...Array.map(prices, ({ cycle: each, price }) =>
              h.div.key(each).children(store.price[each](format.money(price))),
            ),
            Array.isReadonlyArrayEmpty(prices) && cycle !== "free" && words.messages.vocabulary.cycle[cycle],
          ),
        isNumber: true,
      },
      {
        name: null,
        cell: ({ id, signsIn }) =>
          signsIn && OpenPanel(h, { key: id, props: { id, to: null, label: services.panel.open, look: "text" } }),
      },
    ],
  });
};
