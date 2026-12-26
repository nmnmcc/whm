/** What is in an order, how each part of it stands, and what it costs. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { DomainBadge, ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { OwnInvoiceView } from "#domain/Invoices";
import type { OrderContent, OrderView } from "#domain/Orders";
import type { ContactPermission } from "#domain/Vocabulary";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { contentName } from "#localization/Ordered";
import { sumsOf } from "#localization/Sums";

import { CustomerRoute } from "../../routes.ts";

/** Everything in an order alike: what it is, what it is for, and how that stands. */
const thingsIn = ({ change, domains, renewals, renewedServices, services }: OrderView) => [
  ...Array.map(services, ({ billed, cycle, domain, id, product, quantity, status }) => ({
    id,
    content: { _tag: "Service", product, quantity } satisfies OrderContent,
    of: { _tag: "Service", id, domain, cycle, status } as const,
    billed,
  })),
  ...Array.map(domains, ({ billed, id, kind, lacksCode, name, status, years }) => ({
    id,
    content: { _tag: "Domain", kind, years } satisfies OrderContent,
    of: { _tag: "Domain", id, name, status, lacksCode } as const,
    billed,
  })),
  ...(change === null
    ? []
    : [
        {
          id: change.service.id,
          content: { _tag: "Change", from: change.from, to: change.to } satisfies OrderContent,
          of: { _tag: "Change", ...change.service, cycle: change.to.cycle, isMade: change.isMade } as const,
          billed: change.billed,
        },
      ]),
  ...Array.map(renewedServices, ({ billed, domain, id, product }) => ({
    id,
    content: { _tag: "ServiceRenewal", product } satisfies OrderContent,
    of: { _tag: "Service", id, domain, cycle: null, status: null } as const,
    billed,
  })),
  ...Array.map(renewals, ({ billed, id, name }) => ({
    id,
    content: { _tag: "DomainRenewal" } satisfies OrderContent,
    of: { _tag: "Domain", id, name, status: null, lacksCode: false } as const,
    billed,
  })),
];

export const OrderContents = <M>(
  h: Html.H<M>,
  words: Wording,
  { orders: own }: CustomerTexts,
  order: OrderView,
  /** What says more of the taxes, for whoever may see it. */
  invoice: OwnInvoiceView | null,
  may: (needed: ContactPermission) => boolean,
) => {
  const { format } = words;
  const { document, vocabulary } = words.messages;
  const things = thingsIn(order);
  const discount = Amount.sumAll(Array.map(things, ({ billed }) => billed?.discount.amount ?? Amount.zero));
  const linked = (name: string, permission: ContactPermission, href: string) =>
    may(permission) ? h.a.attr("href", href).children(name) : h.span(name);
  return Part(
    h,
    { title: own.contents },
    Table(h, words, {
      rows: things,
      key: ({ content, id }) => `${content._tag} ${id}`,
      empty: { add: null },
      columns: [
        {
          name: own.contents,
          cell: ({ content, of }) => {
            const name = contentName(words, content);
            const [thing, about] =
              of._tag === "Domain"
                ? [
                    linked(format.host(of.name), "domains", CustomerRoute.Domain.href({ params: { name: of.name } })),
                    name,
                  ]
                : [
                    linked(name, "services", CustomerRoute.Service.href({ params: { id: of.id } })),
                    of.domain === null ? null : format.host(of.domain),
                  ];
            return h.div.children(thing, about !== null && h.p.class("small faint").children(about));
          },
        },
        {
          name: own.cycle,
          cell: ({ billed, of }) =>
            billed !== null && billed.period !== null
              ? format.period(billed.period)
              : of._tag === "Domain" || of.cycle === null
                ? null
                : vocabulary.cycle[of.cycle],
        },
        {
          name: own.part,
          cell: ({ of }) => {
            if (of._tag === "Change") {
              return Status(h, of.isMade ? "good" : "quiet", of.isMade ? own.made : own.unmade);
            }
            if (of.status === null) return null;
            if (of._tag !== "Domain") return ServiceBadge(h, words, of.status);
            return of.lacksCode
              ? Status(h, "warn", words.messages.rule.auth_code_required)
              : DomainBadge(h, words, of.status);
          },
        },
        {
          name: document.amount,
          isNumber: true,
          cell: ({ billed }) => billed !== null && format.money(billed.price),
        },
      ],
      sums: [
        // What each thing costs stands above as it is without what a promotion takes off.
        ...(discount === 0
          ? []
          : [
              {
                label: order.promotion ?? document.discount,
                value: format.money({ amount: Amount.negate(discount), currency: order.total.currency }),
                isTotal: false,
              },
            ]),
        ...(invoice === null
          ? [{ label: document.total, value: format.money(order.total), isTotal: true }]
          : sumsOf({ ...invoice, currency: invoice.total.currency, total: invoice.total.amount }, words)),
      ],
    }),
  );
};
