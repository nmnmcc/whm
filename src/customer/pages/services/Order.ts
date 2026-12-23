/** An order, with what came of it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day } from "#components/Show";
import { DomainBadge, InvoiceBadge, OrderBadge, ServiceBadge } from "#components/Status";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import type { OrderView } from "#domain/Orders";
import { counted } from "#localization/Counted";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Ask } from "../support/Ask.ts";

class GetOrder extends UiHttpApi.QueryService<GetOrder>()("customer/GetOrder", {
  ...queries,
  group: "orders",
  endpoint: "get",
}) {}

export const Order = Html.component({
  name: "Order",
  props: Schema.Struct({ route: CustomerRoute.subset(["Order"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { order: { query: GetOrder, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { document, vocabulary } = words.messages;
      const { orders: own } = texts.services;
      const may = (needed: "billing" | "domains" | "services") =>
        visit.session !== null && mayAccess(visit.session, needed);

      /** What happens next, as long as the order waits for something. */
      const next = ({ invoice, status }: OrderView) => {
        if (status !== "pending") return null;
        if (invoice?.status !== "unpaid") return h.p.class("notice").children(own.checking);
        return h.div
          .class("notice notice-warn row")
          .children(
            h.p(own.unpaid),
            may("billing") &&
              h.a.attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } })).children(own.toInvoice),
          );
      };

      /** Everything that was ordered: each add-on below the service that it is for. */
      const items = ({ domains, renewals, renewedServices, services }: OrderView) =>
        h.ul.class("brief").children(
          ...Array.map(services, ({ domain, id, parentId, product, quantity, status }) => {
            const name = counted(words, words.translate(product), quantity);
            const isBelow = Array.some(services, (other) => other.id === parentId);
            const shown = isBelow ? `+ ${name}` : name;
            return h.li
              .key(id)
              .children(
                h.div(
                  may("services")
                    ? h.a.attr("href", CustomerRoute.Service.href({ params: { id } })).children(shown)
                    : shown,
                  !isBelow && domain !== null && h.div.class("small faint").children(format.host(domain)),
                ),
                ServiceBadge(h, words, status),
              );
          }),
          ...Array.map(domains, ({ id, kind, name, status, years }) =>
            h.li
              .key(id)
              .children(
                h.div(
                  may("domains")
                    ? h.a.attr("href", CustomerRoute.Domain.href({ params: { id } })).children(format.host(name))
                    : format.host(name),
                  h.div
                    .class("small faint")
                    .children(`${vocabulary.domainKind[kind]} · ${texts.domains.years(format.count(years))}`),
                ),
                DomainBadge(h, words, status),
              ),
          ),
          ...Array.map(renewedServices, ({ domain, id, period, product }) => {
            const name = words.translate(product);
            return h.li
              .key(`renewed ${id}`)
              .children(
                h.div(
                  may("services")
                    ? h.a.attr("href", CustomerRoute.Service.href({ params: { id } })).children(name)
                    : name,
                  domain !== null && h.div.class("small faint").children(format.host(domain)),
                ),
                own.renewed(format.period(period)),
              );
          }),
          ...Array.map(renewals, ({ id, name, until }) =>
            h.li
              .key(`renewal ${id}`)
              .children(
                h.div(
                  may("domains")
                    ? h.a.attr("href", CustomerRoute.Domain.href({ params: { id } })).children(format.host(name))
                    : format.host(name),
                  h.div.class("small faint").children(texts.domains.renewals.until(format.day(until))),
                ),
              ),
          ),
        );

      return LoadedPage(h, words, h.queries.order, (order) => {
        const { invoice, notes, number, placedOn, promotion, status, total } = order;
        return Page(h, {
          props: { title: own.title(number), isPrivate: true },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                state: OrderBadge(h, words, status),
                notices: [next(order)],
                figures: Figures(h, [
                  [document.day, Day(h, words, placedOn)],
                  [
                    own.invoice,
                    invoice === null
                      ? null
                      : h.span
                          .class("row")
                          .children(
                            may("billing")
                              ? h.a
                                  .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } }))
                                  .children(invoice.number)
                              : invoice.number,
                            InvoiceBadge(h, words, invoice.status),
                          ),
                  ],
                  [own.promotion, promotion],
                  [document.total, format.money(total)],
                ]),
                aside: [
                  notes !== "" && Part(h, { title: own.notes }, h.p.class("written").children(notes)),
                  Ask(h, { props: { about: { subject: own.title(number) } } }),
                ],
              },
              Part(h, { title: own.items }, items(order)),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetOrder.layer));
