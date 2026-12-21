/** What was ordered, by whom, what came of it, and whether it is accepted. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Facts } from "#components/Show";
import { DomainBadge, OrderBadge, ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { Withdrawal } from "#domain/Orders";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, DomainLink, InvoiceLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetOrder extends UiHttpApi.QueryService<GetOrder>()("staff/GetOrder", {
  ...queries,
  group: "staffOrders",
  endpoint: "get",
}) {}
class AcceptOrder extends UiHttpApi.CommandService<AcceptOrder>()("staff/AcceptOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "accept",
}) {}
class WithdrawOrder extends UiHttpApi.CommandService<WithdrawOrder>()("staff/WithdrawOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "withdraw",
}) {}

const AcceptButton = Action.make("AcceptButton", OrderId, {
  command: AcceptOrder,
  args: (id) => ({ params: { id } }),
});
const WithdrawButton = Action.make("WithdrawButton", Schema.Struct({ id: OrderId, as: Withdrawal }), {
  command: WithdrawOrder,
  args: ({ as, id }) => ({ params: { id }, payload: { as } }),
});

export const Order = Html.component({
  name: "Order",
  props: Schema.Struct({ route: StaffRoute.subset(["Order"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { order: { query: GetOrder, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { document, vocabulary } = words.messages;
      const { sales, titles } = texts;
      const own = sales.order;

      return LoadedPage(h, words, h.queries.order, (order) => {
        const { addons, customer, domains, id, invoice, number, renewals, services, status } = order;
        const isOpen = status === "pending" || status === "active";
        return Page(h, {
          props: { title: own.title(number) },
          view: (page) =>
            h.article.class("stack-l stack").children(
              h.div.class("row").children(page.title(h.h1), OrderBadge(h, words, status)),
              Facts(h, [
                [titles.Customer, CustomerLink(h, visit, customer)],
                [sales.orderedOn, Day(h, words, order.placedOn)],
                [sales.ip, order.ip],
                [document.total, words.format.money(order.total)],
                [titles.Invoice, invoice === null ? null : InvoiceLink(h, words, visit, invoice)],
                [titles.Promotion, order.promotion],
                [own.notes, order.notes === "" ? null : h.span.class("written").children(order.notes)],
              ]),
              isOpen &&
                h.section.class("card stack").children(
                  h.h2(sales.actions),
                  status === "pending" &&
                    h.div
                      .class("stack")
                      .children(
                        h.p(own.acceptHint),
                        AcceptButton(h, { props: { subject: id, label: own.accept, look: "primary" } }),
                      ),
                  h.div.class("row").children(
                    WithdrawButton(h, {
                      key: "cancelled",
                      props: {
                        subject: { id, as: "cancelled" },
                        label: own.cancel,
                        look: "bad",
                        doubt: { question: own.cancelQuestion(number), consequence: own.consequence },
                      },
                    }),
                    WithdrawButton(h, {
                      key: "fraud",
                      props: {
                        subject: { id, as: "fraud" },
                        label: own.fraud,
                        look: "bad",
                        doubt: { question: own.fraudQuestion(number), consequence: own.consequence },
                      },
                    }),
                  ),
                ),
              Array.isReadonlyArrayNonEmpty(services) &&
                h.section.class("stack").children(
                  h.h2(titles.Services),
                  Table(h, words, {
                    rows: services,
                    key: (service) => service.id,
                    columns: [
                      { name: titles.Service, cell: (service) => ServiceLink(h, words, visit, service) },
                      { name: sales.state, cell: (service) => ServiceBadge(h, words, service.status) },
                    ],
                  }),
                ),
              Array.isReadonlyArrayNonEmpty(addons) &&
                h.section.class("stack").children(
                  h.h2(titles.Addons),
                  Table(h, words, {
                    rows: addons,
                    key: (addon) => addon.id,
                    columns: [
                      { name: titles.Addon, cell: ({ name }) => words.translate(name) },
                      { name: sales.state, cell: (addon) => ServiceBadge(h, words, addon.status) },
                    ],
                  }),
                ),
              Array.isReadonlyArrayNonEmpty(domains) &&
                h.section.class("stack").children(
                  h.h2(titles.Domains),
                  Table(h, words, {
                    rows: domains,
                    key: (domain) => domain.id,
                    columns: [
                      { name: titles.Domain, cell: (domain) => DomainLink(h, words, visit, domain) },
                      { name: own.kind, cell: ({ kind }) => vocabulary.domainKind[kind] },
                      { name: own.time, cell: ({ years }) => own.years(words.format.count(years)) },
                      { name: sales.state, cell: (domain) => DomainBadge(h, words, domain.status) },
                    ],
                  }),
                ),
              Array.isReadonlyArrayNonEmpty(renewals) &&
                h.section.class("stack").children(
                  h.h2(own.renewals),
                  Table(h, words, {
                    rows: renewals,
                    key: (domain) => domain.id,
                    columns: [
                      { name: titles.Domain, cell: (domain) => DomainLink(h, words, visit, domain) },
                      { name: own.until, cell: ({ until }) => Day(h, words, until) },
                    ],
                  }),
                ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetOrder.layer, AcceptOrder.layer, WithdrawOrder.layer]));
