/** What was ordered, by whom, what came of it, and whether it is accepted. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Facts } from "#components/Show";
import { DomainBadge, OrderBadge, ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { WithdrawnStatus } from "#domain/Orders";

import { commands, queries } from "../../Client.ts";
import { CustomerBar } from "../../CustomerBar.ts";
import { CustomerLink, DomainLink, InvoiceLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { LabelTag } from "./Labels.ts";
import { OrderForms } from "./OrderForms.ts";

class GetOrder extends UiHttpApi.QueryService<GetOrder>()("staff/GetOrder", {
  ...queries,
  group: "staffOrders",
  endpoint: "get",
}) {}
class ReopenOrder extends UiHttpApi.CommandService<ReopenOrder>()("staff/ReopenOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "reopen",
}) {}
class RemoveOrder extends UiHttpApi.CommandService<RemoveOrder>()("staff/RemoveOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "remove",
}) {}

const args = (id: OrderId) => ({ params: { id } });
const ReopenButton = Action.make("ReopenButton", OrderId, { command: ReopenOrder, args });
const RemoveButton = Action.make("RemoveButton", OrderId, { command: RemoveOrder, args });

const Message = UiSchema.TaggedEnum({ Finished: {}, Removed: {} });

const isWithdrawn = Schema.is(WithdrawnStatus);

const { Order: address, Orders: list } = Router.navigable(StaffRoute);

export const Order = Html.component({
  name: "Order",
  props: Schema.Struct({ route: StaffRoute.subset(["Order"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { order: { query: GetOrder, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Removed: ($) => $.run(list.replace().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { document, vocabulary } = words.messages;
      const { sales, titles } = texts;
      const own = sales.order;

      const { form } = h.props.route.search;

      return LoadedPage(h, words, h.queries.order, (order) => {
        const {
          affiliate,
          customer,
          domains,
          id,
          invoice,
          label,
          number,
          renewals,
          renewedServices,
          services,
          status,
        } = order;

        const opening = (which: NonNullable<typeof form>, said: string) =>
          LinkButton(h, {
            label: said,
            href: StaffRoute.Order.href({ params: { id }, search: { form: which } }),
            color: "outlined",
          });
        const formOf = (which: "accept" | NonNullable<typeof form>) =>
          OrderForms(h, {
            key: which,
            props: { order, form: which },
            onEmit: { Finished: () => Message.Finished() },
          });

        const details = () => [
          Facts(h, [
            [sales.orderedOn, Day(h, words, order.placedOn)],
            [sales.ip, order.ip],
            [document.total, words.format.money(order.total)],
            [titles.Invoice, invoice === null ? null : InvoiceLink(h, words, visit, invoice)],
            [titles.Promotion, order.promotion],
            [titles.Affiliate, affiliate === null ? null : CustomerLink(h, words, visit, affiliate)],
            [own.notes, order.notes === "" ? null : h.span.class("written").children(order.notes)],
          ]),
          h.div.class("row").children(
            !isWithdrawn(status) && opening("withdraw", own.cancel),
            opening("label", own.label),
            visit.may("billing") && Array.isReadonlyArrayNonEmpty(services) && opening("affiliate", titles.Affiliate),
            status !== "pending" &&
              ReopenButton(h, {
                props: {
                  subject: id,
                  label: own.reopen,
                  doubt: { question: own.reopenQuestion(number), consequence: own.reopenConsequence },
                },
              }),
            isWithdrawn(status) &&
              RemoveButton(h, {
                props: {
                  subject: id,
                  label: own.remove,
                  look: "bad",
                  doubt: { question: own.removeQuestion(number), consequence: own.removeConsequence },
                },
                onEmit: { Done: () => Message.Removed() },
              }),
          ),
          status === "pending" && formOf("accept"),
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
          Array.isReadonlyArrayNonEmpty(renewedServices) &&
            h.section.class("stack").children(
              h.h2(own.renewedServices),
              Table(h, words, {
                rows: renewedServices,
                key: (service) => service.id,
                columns: [
                  { name: titles.Service, cell: (service) => ServiceLink(h, words, visit, service) },
                  { name: own.period, cell: ({ period }) => words.format.period(period) },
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
        ];

        return Page(h, {
          props: { title: own.title(number) },
          view: (page) =>
            h.article
              .class("stack-l stack")
              .children(
                h.div.class("row").children(page.title(h.h1), OrderBadge(h, words, status), LabelTag(h, label)),
                CustomerBar(h, customer),
                ...(form === undefined ? details() : [formOf(form)]),
              ),
        });
      });
    },
  })
  .pipe(Component.provide([GetOrder.layer, ReopenOrder.layer, RemoveOrder.layer]));
