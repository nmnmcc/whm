/** Everything that a customer has or had, and what staff do with several of it at once. */
import { Array, Schema, Struct } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Day, Pager } from "#components/Show";
import { DomainBadge, ServiceBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import type { DomainId, ServiceId } from "#domain/Ids";
import { moduleName } from "#localization/Cells";
import { counted } from "#localization/Counted";

import { serviceTitle } from "../../Links.ts";
import { List } from "../../List.ts";
import { StaffRoute } from "../../routes.ts";
import { Several } from "../../Several.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Recurring } from "../sales/Recurring.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";
import { HoldingsDeed } from "./HoldingsForm.ts";
import { ListCustomerDomains, ListCustomerServices } from "./Records.ts";

type Held =
  | { readonly _tag: "Service"; readonly id: ServiceId; readonly name: string }
  | { readonly _tag: "Domain"; readonly id: DomainId; readonly name: string };

export const CustomerHoldings = Html.component({
  name: "CustomerHoldings",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerHoldings"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    services: {
      query: ListCustomerServices,
      args: ({ props: { route } }) => ({
        query: {
          customerId: route.params.id,
          ...(route.search.services === undefined ? {} : { before: route.search.services }),
        },
      }),
    },
    domains: {
      query: ListCustomerDomains,
      args: ({ props: { route } }) => ({
        query: {
          customerId: route.params.id,
          ...(route.search.domains === undefined ? {} : { before: route.search.domains }),
        },
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { vocabulary } = messages;
      const { customers, sales, titles } = texts;
      const own = customers.holdings;
      const { params, search } = h.props.route;
      const way = (gateway: Parameters<typeof moduleName>[0] | null) =>
        gateway === null ? null : moduleName(gateway, words.naming);

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerHoldings", (customer) =>
        Loaded(h, words, h.queries.services, (services) =>
          Loaded(h, words, h.queries.domains, (domains) => {
            const titleOf = (service: (typeof services.entries)[number]) =>
              counted(words, serviceTitle(words, texts, service), service.quantity);
            const held: ReadonlyArray<Held> = [
              ...Array.map(services.entries, (service) => ({
                _tag: "Service" as const,
                id: service.id,
                name: titleOf(service),
              })),
              ...Array.map(domains.entries, ({ id, name }) => ({
                _tag: "Domain" as const,
                id,
                name: format.host(name),
              })),
            ];
            return Several(
              h,
              words,
              texts,
              {
                rows: held,
                name: ({ name }) => name,
                actions:
                  visit.may("services.change") &&
                  ((chosen) => [
                    HoldingsDeed(h, {
                      props: {
                        route: h.props.route,
                        services: Array.flatMap(chosen, (each) => (each._tag === "Service" ? [each.id] : [])),
                        domains: Array.flatMap(chosen, (each) => (each._tag === "Domain" ? [each.id] : [])),
                        currency: customer.credit.currency,
                      },
                    }),
                  ]),
              },
              h.div.class("stack-l stack").children(
                visit.may("services.change") && h.p(own.intro),
                h.section.class("stack").children(
                  h.h2(titles.Services),
                  List(h, words, texts, {
                    label: titles.Services,
                    rows: services.entries,
                    name: titleOf,
                    href: ({ id }) => StaffRoute.Service.href({ params: { id } }),
                    first: { name: titles.Service },
                    columns: [
                      {
                        name: sales.state,
                        isBeside: true,
                        cell: (row, { status }) => ServiceBadge(row, words, status),
                      },
                      {
                        name: sales.nextDue,
                        needsName: true,
                        cell: (row, { nextDue }) => (nextDue === null ? null : Day(row, words, nextDue)),
                      },
                      { name: messages.common.payMethods.way, needsName: true, cell: (_, { gateway }) => way(gateway) },
                      {
                        name: own.sparedUntil,
                        needsName: true,
                        cell: (row, { spareUntil }) => (spareUntil === null ? null : Day(row, words, spareUntil)),
                      },
                      {
                        name: sales.price,
                        isNumber: true,
                        cell: (row, { cycle, recurring }) => Recurring(row, words, recurring, vocabulary.cycle[cycle]),
                      },
                    ],
                  }),
                  Pager(h, words, search.services, nextOf(services), ({ before }) =>
                    StaffRoute.CustomerHoldings.href({
                      params,
                      search: { ...Struct.omit(search, ["services"]), ...(before && { services: before }) },
                    }),
                  ),
                ),
                h.section.class("stack").children(
                  h.h2(titles.Domains),
                  List(h, words, texts, {
                    label: titles.Domains,
                    rows: domains.entries,
                    name: ({ name }) => format.host(name),
                    href: ({ id }) => StaffRoute.Domain.href({ params: { id } }),
                    first: { name: titles.Domain },
                    columns: [
                      { name: sales.state, isBeside: true, cell: (row, { status }) => DomainBadge(row, words, status) },
                      { name: sales.nextDue, needsName: true, cell: (row, { nextDue }) => Day(row, words, nextDue) },
                      { name: messages.common.payMethods.way, needsName: true, cell: (_, { gateway }) => way(gateway) },
                      {
                        name: sales.price,
                        isNumber: true,
                        cell: (row, { recurring, years }) =>
                          Recurring(row, words, recurring, sales.order.years(format.count(years))),
                      },
                    ],
                  }),
                  Pager(h, words, search.domains, nextOf(domains), ({ before }) =>
                    StaffRoute.CustomerHoldings.href({
                      params,
                      search: { ...Struct.omit(search, ["domains"]), ...(before && { domains: before }) },
                    }),
                  ),
                ),
              ),
            );
          }),
        ),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, ListCustomerServices.layer, ListCustomerDomains.layer]));
