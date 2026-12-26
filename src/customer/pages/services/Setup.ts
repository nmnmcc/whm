/** A service that was ordered and does not run yet: what has to happen before it does, and who does that. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Hosts } from "#components/Hosts";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Day } from "#components/Show";
import { InvoiceBadge, ServiceBadge } from "#components/Status";
import { Words } from "#components/Words";
import { isPaying } from "#domain/Hold";
import { OwnServiceView } from "#domain/Services";
import { moduleName } from "#localization/Cells";

import { History } from "../../History.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetInvoice } from "../billing/OwnInvoice.ts";
import { payLink } from "../billing/PayLink.ts";
import { GetTransfer, Payee, Remarks } from "../billing/Transferring.ts";
import { CancelButton, GetOrder } from "../orders/GetOrder.ts";
import { Progress, stageOf } from "../orders/Progress.ts";
import { Prices } from "../products/Cells.ts";
import { FindDirections } from "../store/Queries.ts";
import { planOf, titleOf } from "./Frame.ts";
import { rightsOf } from "./Rights.ts";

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
    invoice: {
      query: GetInvoice,
      args: ({ props: { service } }) =>
        service.owed?.hold === "Transfer" ? { params: { id: service.owed.id } } : undefined,
    },
    transfer: {
      query: GetTransfer,
      args: ({ queries: { invoice } }) => {
        const found = Option.getOrNull(AsyncResult.value(invoice));
        const gateway = found?.awaited?.gateway ?? null;
        return found === null || gateway === null ? undefined : { params: { id: found.id, gateway } };
      },
    },
    directions: {
      query: FindDirections,
      // A domain that is registered here is led by who sets up the website.
      args: ({ props: { service } }) =>
        service.isWebsite && service.registration === null && service.domain !== null && service.productId !== null
          ? { params: { id: service.productId }, query: { name: service.domain } }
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
      const { document } = messages;
      const { list, service: own, setup } = texts.services;
      const { service } = h.props;
      const { domain, id, owed, server } = service;
      const { may } = rightsOf(visit, service);
      const order = Option.getOrNull(AsyncResult.value(h.queries.order));
      const transfer = Option.getOrNull(AsyncResult.value(h.queries.transfer));
      const title = titleOf(words, service);

      const invoice = order?.invoice ?? null;
      return Page(h, {
        props: { title, isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              state:
                stageOf(order) === "payment" && invoice !== null
                  ? InvoiceBadge(h, words, invoice.status)
                  : ServiceBadge(h, words, service.status),
              actions: [
                owed !== null &&
                  !isPaying(owed.hold) &&
                  may("billing") &&
                  LinkButton(h, {
                    label: texts.billing.invoice.payAmount(format.money(owed.balance)),
                    href: payLink(owed.id),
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
              [document.method, transfer === null ? null : moduleName(transfer.way.gateway, words.naming)],
              [document.dueOn, owed === null ? null : Day(h, words, owed.dueOn)],
              [own.toPay, owed === null ? null : format.money(owed.balance)],
              [list.price, owed === null ? Prices(h, words, texts, service) : null],
            ]),
            Progress(h, words, texts, {
              order,
              operator: visit.site.companyName,
              last: setup.step,
              what: setup.create(planOf(words, service)),
              directions: Option.getOrElse(AsyncResult.value(h.queries.directions), () => []),
            }),
            transfer !== null && Remarks(h, words, transfer),
            h.div.class("columns columns-l").children(
              transfer !== null &&
                Part(h, { title: moduleName(transfer.way.gateway, words.naming) }, Payee(h, words, texts, transfer)),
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
  .pipe(Component.provide([GetOrder.layer, GetInvoice.layer, GetTransfer.layer, FindDirections.layer]));
