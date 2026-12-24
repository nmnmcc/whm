/** A service that was ordered and does not run yet: what has to happen before it does, and who does that. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Hosts } from "#components/Hosts";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Day, Status } from "#components/Show";
import { Stages } from "#components/Stages";
import { InvoiceBadge, ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { OwnServiceView } from "#domain/Services";

import { History } from "../../History.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CancelButton, GetOrder } from "../orders/GetOrder.ts";
import { Prices } from "../products/Cells.ts";
import { planOf, titleOf } from "./Frame.ts";
import { rightsOf } from "./Rights.ts";

type Stage = "done" | "payment" | "review" | "setup";

export const Setup = Html.component({
  name: "Setup",
  props: Schema.Struct({ service: OwnServiceView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    order: {
      query: GetOrder,
      args: ({ props: { service }, reads: { visit } }) =>
        service.order !== null && rightsOf(visit, service).may("orders")
          ? { params: { id: service.order.id } }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { document, vocabulary } = messages;
      const { list, service: own, setup } = texts.services;
      const { service } = h.props;
      const { domain, id, owed, server } = service;
      const { may } = rightsOf(visit, service);
      const order = Option.getOrNull(AsyncResult.value(h.queries.order));
      const title = titleOf(words, service);
      const operator = visit.site.companyName;

      const invoice = order?.invoice ?? null;
      const isUnpaid = invoice?.status === "unpaid";
      const isAccepted = order === null || order.status !== "pending";
      const stage: Stage = isAccepted ? "setup" : isUnpaid ? "payment" : "review";

      const waiting = () => Status(h, "quiet", setup.waiting);
      const underWay = () => Status(h, "warn", setup.underWay);
      const done = () => Status(h, "good", setup.done);
      const tasks = [
        ...(order === null || invoice === null
          ? []
          : [
              {
                key: "payment",
                what: setup.payment(format.money(order.total)),
                by: vocabulary.actorKind.customer,
                state: () => InvoiceBadge(h, words, invoice.status),
              },
            ]),
        ...(order === null
          ? []
          : [
              {
                key: "review",
                what: setup.review(order.number),
                by: operator,
                state: stage === "payment" ? waiting : stage === "review" ? underWay : done,
              },
            ]),
        {
          key: "setup",
          what: setup.create(planOf(words, service)),
          by: operator,
          state: stage === "setup" ? underWay : waiting,
        },
      ];

      return Page(h, {
        props: { title, isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              state:
                stage === "payment" && invoice !== null
                  ? InvoiceBadge(h, words, invoice.status)
                  : ServiceBadge(h, words, service.status),
              actions: [
                owed !== null &&
                  owed.hold !== "Payment" &&
                  may("billing") &&
                  LinkButton(h, {
                    label: texts.billing.invoice.payAmount(format.money(owed.balance)),
                    href: CustomerRoute.Invoice.href({ params: { id: owed.id } }),
                    look: "main",
                  }),
                may("support") &&
                  LinkButton(h, {
                    label: texts.titles.NewTicket,
                    href: CustomerRoute.NewTicket.href({ search: { service: id } }),
                  }),
                order !== null &&
                  order.isCancellable &&
                  CancelButton(h, {
                    props: {
                      subject: order.id,
                      label: texts.orders.cancel,
                      success: texts.orders.cancelled,
                      doubt: { question: texts.orders.cancel, consequence: texts.orders.withInvoice },
                    },
                  }),
              ],
            }),
            Figures(h, [
              [texts.home.plan, domain === null ? null : planOf(words, service)],
              [
                own.order,
                service.order === null
                  ? null
                  : may("orders")
                    ? h.a
                        .attr("href", CustomerRoute.Order.href({ params: { id: service.order.id } }))
                        .children(service.order.number)
                    : service.order.number,
              ],
              [
                texts.orders.invoice,
                invoice === null
                  ? null
                  : may("billing")
                    ? h.a
                        .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } }))
                        .children(invoice.number)
                    : invoice.number,
              ],
              [document.dueOn, owed === null ? null : Day(h, words, owed.dueOn)],
              [own.toPay, owed === null ? null : format.money(owed.balance)],
              [list.price, Prices(h, words, texts, service)],
            ]),
            order !== null &&
              Stages(
                h,
                [
                  { key: "payment", label: setup.steps.payment },
                  { key: "review", label: setup.steps.review },
                  { key: "setup", label: setup.steps.setup },
                  { key: "done", label: setup.steps.done },
                ],
                stage,
              ),
            Part(
              h,
              { title: setup.title },
              Table(h, words, {
                rows: tasks,
                key: ({ key }) => key,
                empty: { add: null },
                columns: [
                  { name: setup.task, cell: ({ what }) => what },
                  { name: setup.by, cell: ({ by }) => by },
                  { name: list.status, cell: ({ state }) => state() },
                ],
              }),
            ),
            h.div.class("columns columns-l").children(
              server !== null &&
                Array.isReadonlyArrayNonEmpty(server.nameservers) &&
                Part(h, { title: own.nameservers }, Hosts(h, words, server.nameservers)),
              // Until it runs nothing but its order has a history.
              History(h, { props: { about: service.order?.id ?? id } }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetOrder.layer));
