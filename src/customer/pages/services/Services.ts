/** The services of the customer. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Day, Pager } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { ServiceStatus } from "#domain/Vocabulary";
import { counted } from "#localization/Counted";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListServices extends UiHttpApi.QueryService<ListServices>()("customer/ListServices", {
  ...queries,
  group: "services",
  endpoint: "list",
}) {}

/** Nobody is asked to look for what they were suspected of. */
const sought = Array.filter(ServiceStatus.literals, (status) => status !== "fraud");

export const Services = Html.component({
  name: "Services",
  props: Schema.Struct({ route: CustomerRoute.subset(["Services"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { services: { query: ListServices, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { common, vocabulary } = words.messages;
      const { list: own } = texts.services;
      const { before, ...search } = h.props.route.search;
      const isNarrowed = search.search !== undefined || search.status !== undefined;
      const mayOrder = visit.session !== null && mayAccess(visit.session, "orders");
      return Page(h, {
        props: { title: texts.titles.Services },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                mayOrder &&
                  LinkButton(h, {
                    label: own.order,
                    look: "main",
                    icon: "add",
                    href: CustomerRoute.Store.href(),
                  }),
                mayOrder &&
                  visit.site.renewAhead &&
                  LinkButton(h, {
                    label: texts.titles.ServiceRenewals,
                    href: CustomerRoute.ServiceRenewals.href(),
                  }),
              ],
            }),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: search.search }),
              FilterChoice({
                label: own.status,
                name: "status",
                value: search.status,
                options: Array.map(sought, (value) => ({
                  value,
                  label: vocabulary.serviceStatus[value],
                })),
              }),
            ),
            Loaded(h, words, h.queries.services, (services) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: services.entries,
                  key: ({ id }) => id,
                  empty: isNarrowed
                    ? { text: common.notFound, add: null }
                    : {
                        text: own.empty,
                        add: mayOrder ? { label: own.order, href: CustomerRoute.Store.href() } : null,
                      },
                  columns: [
                    {
                      name: own.service,
                      cell: ({ domain, id, product, quantity }) =>
                        h.div(
                          h.a
                            .attr("href", CustomerRoute.Service.href({ params: { id } }))
                            .children(counted(words, words.translate(product), quantity)),
                          domain !== null && h.div.class("small faint").children(format.host(domain)),
                        ),
                    },
                    { name: own.status, cell: ({ status }) => ServiceBadge(h, words, status) },
                    {
                      name: own.nextPayment,
                      cell: ({ nextDue }) => (nextDue === null ? null : Day(h, words, nextDue)),
                    },
                    {
                      name: own.price,
                      cell: ({ cycle, recurring }) =>
                        h.div(
                          recurring.amount > 0 && h.div(format.money(recurring)),
                          h.div.class("small faint").children(vocabulary.cycle[cycle]),
                        ),
                      isNumber: true,
                    },
                  ],
                }),
                Pager(h, words, before, nextOf(services), (more) =>
                  CustomerRoute.Services.href({ search: { ...search, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListServices.layer));
