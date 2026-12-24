/** The services of all customers. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Day, Pager } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { ServiceStatus } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Selection } from "../../Selection.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../../Waiting.ts";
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
  queries: {
    services: {
      query: ListServices,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["edit", "saving"]) }),
    },
    counts: { query: GetCounts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { sales: own, titles } = texts;
      const { edit, saving, ...search } = h.props.route.search;
      const { customerId, orderId, productId, serverId } = search;
      const parts = [
        FilterText({ label: own.services.search, name: "search", value: search.search }),
        FilterChoice({
          label: own.state,
          name: "status",
          value: search.status,
          options: Array.map(ServiceStatus.literals, (value) => ({ value, label: vocabulary.serviceStatus[value] })),
        }),
      ];

      return Page(h, {
        props: { title: titles.Services },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: {
                    label: titles.NewService,
                    needs: "services.change",
                    href:
                      customerId === undefined
                        ? StaffRoute.Services.href({ search: { ...search, edit: "new" } })
                        : StaffRoute.NewService.href({ params: { id: customerId } }),
                  },
                }),
              ],
            }),
            ForWhom(h, { props: { of: "NewService", isOpen: edit === "new" } }),
            SavedViews(h, {
              props: {
                label: own.state,
                tabs: stateViews(words, {
                  names: { pending: vocabulary.serviceStatus.pending, active: vocabulary.serviceStatus.active },
                  counts: Option.match(AsyncResult.value(h.queries.counts), {
                    onNone: () => ({}),
                    onSome: ({ activeServices, pendingServices }) => ({
                      active: activeServices,
                      pending: pendingServices,
                    }),
                  }),
                  now: search.status,
                  href: (status) =>
                    StaffRoute.Services.href({
                      search: {
                        ...Struct.omit(search, ["before", "status"]),
                        ...(status === undefined ? {} : { status }),
                      },
                    }),
                }),
                list: "Services",
                asked: { _tag: "Services", filter: Struct.omit(search, ["before"]) },
                parts,
                saving,
              },
            }),
            Filter(h, ...parts),
            Selection(h, texts, [customerId, orderId, productId, serverId], StaffRoute.Services.href()),
            Loaded(h, words, h.queries.services, (services) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: services.entries,
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    { name: titles.Service, cell: (service) => ServiceLink(h, words, visit, service) },
                    { name: own.state, cell: ({ status }) => ServiceBadge(h, words, status) },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    { name: own.username, cell: ({ username }) => (username === "" ? null : h.code(username)) },
                    {
                      name: own.nextDue,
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
  .pipe(Component.provide([ListServices.layer, GetCounts.layer]));
