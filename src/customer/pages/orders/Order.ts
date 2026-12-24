/** An order: how it stands, what is in it with what each costs, how it is paid, and what happened to it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Status } from "#components/Show";
import { DomainBadge, ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import * as Amount from "#domain/Amount";
import { OrderId } from "#domain/Ids";
import type { OrderContent, OrderView } from "#domain/Orders";
import { contentName } from "#localization/Ordered";
import { sumsOf } from "#localization/Sums";

import { commands, queries } from "../../Client.ts";
import { History } from "../../History.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Ask } from "../support/Ask.ts";
import { NotesForm } from "./NotesForm.ts";
import { OrderState } from "./OrderState.ts";

class GetOrder extends UiHttpApi.QueryService<GetOrder>()("customer/GetOrder", {
  ...queries,
  group: "orders",
  endpoint: "get",
}) {}
class GetInvoiceOfOrder extends UiHttpApi.QueryService<GetInvoiceOfOrder>()("customer/GetInvoiceOfOrder", {
  ...queries,
  group: "billing",
  endpoint: "invoice",
}) {}
class CancelOrder extends UiHttpApi.CommandService<CancelOrder>()("customer/CancelOrder", {
  ...commands,
  group: "orders",
  endpoint: "cancel",
}) {}

const CancelButton = Action.make("CancelOrder", OrderId, {
  command: CancelOrder,
  args: (id) => ({ params: { id } }),
});

/** Everything in an order alike: what it is, what it is for, and how that stands. */
const thingsIn = ({ change, domains, renewals, renewedServices, services }: OrderView) => [
  ...Array.map(services, ({ billed, cycle, domain, id, product, quantity, status }) => ({
    id,
    content: { _tag: "Service", product, quantity } satisfies OrderContent,
    of: { _tag: "Service", id, domain, cycle, status } as const,
    billed,
  })),
  ...Array.map(domains, ({ billed, id, kind, name, status, years }) => ({
    id,
    content: { _tag: "Domain", kind, years } satisfies OrderContent,
    of: { _tag: "Domain", id, name, status } as const,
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
    of: { _tag: "Domain", id, name, status: null } as const,
    billed,
  })),
];

export const Order = Html.component({
  name: "Order",
  props: Schema.Struct({ route: CustomerRoute.subset(["Order"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    order: { query: GetOrder, args: ({ props }) => ({ params: props.route.params }) },
    invoice: {
      query: GetInvoiceOfOrder,
      args: ({ queries: { order }, reads: { visit } }) => {
        const invoice = Option.getOrNull(AsyncResult.value(order))?.invoice ?? null;
        return invoice !== null && visit.session !== null && mayAccess(visit.session, "billing")
          ? { params: { id: invoice.id } }
          : undefined;
      },
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { document, vocabulary } = words.messages;
      const { orders: own } = texts;
      const { params, search } = h.props.route;
      const may = (needed: Parameters<typeof mayAccess>[1]) =>
        visit.session !== null && mayAccess(visit.session, needed);
      const invoice = Option.getOrNull(AsyncResult.value(h.queries.invoice));

      return LoadedPage(h, words, h.queries.order, (order) => {
        const { givenUpOn, isCancellable, notes, number, placedAt, placedBy, placedOn, promotion, status } = order;
        const things = thingsIn(order);
        const discount = Amount.sumAll(Array.map(things, ({ billed }) => billed?.discount.amount ?? Amount.zero));
        const isUnpaid = status === "pending" && order.invoice?.status === "unpaid";
        const isOwed = isUnpaid && invoice !== null && invoice.status === "unpaid" && invoice.hold === null;
        return Page(h, {
          props: { title: own.title(number), isPrivate: true },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                state: OrderState(h, words, order),
                actions: [
                  isOwed &&
                    LinkButton(h, {
                      label: texts.billing.invoice.payAmount(format.money(invoice.balance)),
                      href: CustomerRoute.Invoice.href({ params: { id: invoice.id } }),
                      look: "main",
                    }),
                  isCancellable &&
                    may("orders") &&
                    CancelButton(h, {
                      props: {
                        subject: params.id,
                        label: own.cancel,
                        success: own.cancelled,
                        doubt: { question: own.cancel, consequence: own.withInvoice },
                      },
                    }),
                ],
                notices: [
                  status === "pending" && !isUnpaid && h.p.class("notice").children(own.checking),
                  Front(h, {
                    props: { title: search.edit === "notes" ? own.notes : null, name: "edit" },
                    slots: { form: NotesForm(h, { props: { id: params.id, notes } }) },
                  }),
                ],
                figures: Figures(h, [
                  [document.day, format.instant(placedAt)],
                  [own.placedBy, placedBy === null ? null : (placedBy.name ?? vocabulary.actorKind[placedBy.kind])],
                  [
                    own.invoice,
                    order.invoice === null
                      ? null
                      : may("billing")
                        ? h.a
                            .attr("href", CustomerRoute.Invoice.href({ params: { id: order.invoice.id } }))
                            .children(order.invoice.number)
                        : order.invoice.number,
                  ],
                  [own.promotion, promotion],
                  [document.dueOn, isOwed ? Day(h, words, invoice.dueOn) : null],
                  isOwed
                    ? [document.balance, format.money(invoice.balance)]
                    : [document.total, format.money(order.total)],
                ]),
                timeline: Timeline(
                  h,
                  words,
                  isUnpaid
                    ? vocabulary.invoiceStatus.unpaid
                    : status === "pending"
                      ? vocabulary.ownOrderStatus.pending
                      : null,
                  [
                    [own.placed, placedOn],
                    [document.dueOn, isOwed ? invoice.dueOn : null],
                    [document.paidOn, invoice?.paidOn ?? null],
                    [own.givenUp, givenUpOn],
                  ],
                ),
                aside: [
                  History(h, { props: { about: params.id } }),
                  Ask(h, { props: { about: { subject: own.title(number) } } }),
                ],
              },
              Part(
                h,
                { title: own.contents },
                Table(h, words, {
                  rows: things,
                  key: ({ content, id }) => `${content._tag} ${id}`,
                  empty: { add: null },
                  columns: [
                    { name: own.contents, cell: ({ content }) => contentName(words, content) },
                    {
                      name: own.product,
                      cell: ({ of }) => {
                        if (of._tag === "Domain") {
                          const name = format.host(of.name);
                          return may("domains")
                            ? h.a.attr("href", CustomerRoute.Domain.href({ params: { id: of.id } })).children(name)
                            : name;
                        }
                        const name = of.domain === null ? texts.titles.Service : format.host(of.domain);
                        return may("services")
                          ? h.a.attr("href", CustomerRoute.Service.href({ params: { id: of.id } })).children(name)
                          : name;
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
                        return of._tag === "Domain"
                          ? DomainBadge(h, words, of.status)
                          : ServiceBadge(h, words, of.status);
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
                            label: document.discount,
                            value: format.money({ amount: Amount.negate(discount), currency: order.total.currency }),
                            isTotal: false,
                          },
                        ]),
                    ...(invoice === null
                      ? [{ label: document.total, value: format.money(order.total), isTotal: true }]
                      : sumsOf({ ...invoice, currency: invoice.total.currency, total: invoice.total.amount }, words)),
                  ],
                }),
              ),
              (notes !== "" || (status === "pending" && may("orders"))) &&
                Part(
                  h,
                  {
                    title: own.notes,
                    more:
                      status === "pending" &&
                      may("orders") &&
                      h.a
                        .attr("href", CustomerRoute.Order.href({ params, search: { edit: "notes" } }))
                        .children(own.edit),
                  },
                  h.p.class("written").children(notes === "" ? "–" : notes),
                ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetOrder.layer, GetInvoiceOfOrder.layer, CancelOrder.layer]));
