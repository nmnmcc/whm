/** The services of all customers. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterKept, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { ServiceStatus } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Recurring } from "./Recurring.ts";

class ListServices extends UiHttpApi.QueryService<ListServices>()("staff/ListServices", {
  ...queries,
  group: "staffServices",
  endpoint: "list",
}) {}

export const Services = Html.component({
  name: "Services",
  props: Schema.Struct({ route: StaffRoute.subset(["Services"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { services: { query: ListServices, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { sales: own, titles } = texts;
      const { search } = h.props.route;
      const { customerId, orderId, productId, serverId } = search;

      return Page(h, {
        props: { title: titles.Services },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              words,
              StaffRoute.Services.href(),
              FilterText(h, { label: own.services.search, name: "search", value: search.search }),
              FilterChoice(h, words, {
                label: own.state,
                name: "status",
                value: search.status,
                options: Array.map(ServiceStatus.literals, (value) => ({
                  value,
                  label: vocabulary.serviceStatus[value],
                })),
              }),
              FilterKept(h, "customerId", customerId),
              FilterKept(h, "orderId", orderId),
              FilterKept(h, "productId", productId),
              FilterKept(h, "serverId", serverId),
            ),
            Selection(h, texts, [customerId, orderId, productId, serverId], StaffRoute.Services.href()),
            Loaded(h, words, h.queries.services, (services) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: services.entries,
                  key: ({ id }) => id,
                  columns: [
                    { name: titles.Service, cell: (service) => ServiceLink(h, words, visit, service) },
                    { name: own.state, cell: ({ status }) => ServiceBadge(h, words, status) },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, visit, customer) },
                    { name: own.username, cell: ({ username }) => (username === "" ? null : h.code(username)) },
                    {
                      name: own.nextDue,
                      needsName: true,
                      cell: ({ nextDue }) => (nextDue === null ? null : Day(h, words, nextDue)),
                    },
                    {
                      name: own.price,
                      isNumber: true,
                      cell: ({ cycle, recurring }) => Recurring(h, words, recurring, vocabulary.cycle[cycle]),
                    },
                  ],
                }),
                Pager(h, words, search.before, nextOf(services), (more) =>
                  StaffRoute.Services.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListServices.layer));
