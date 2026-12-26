/** The services of all customers, and what staff do with several of them at once. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Day, Pager, Status } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { daysUntil } from "#domain/CalendarDate";
import { Cycle } from "#domain/Cycle";
import { ServiceState, type StaffServiceEntry, StaffServiceFilter } from "#domain/Services";
import { addressIn } from "#domain/Site";
import { counted } from "#localization/Counted";

import { addresses, queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { CustomerLink, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Selection } from "../../Selection.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { HoldingsActions } from "./ManyHoldings.ts";
import { Recurring } from "./Recurring.ts";
import { ListPlaces } from "./ServiceFields.ts";

class ListServices extends UiHttpApi.QueryService<ListServices>()("staff/ListServices", {
  ...queries,
  group: "staffServices",
  endpoint: "list",
}) {}
class CountServices extends UiHttpApi.QueryService<CountServices>()("staff/CountServices", {
  ...queries,
  group: "staffServices",
  endpoint: "counts",
}) {}

type Search = Extract<StaffRoute, { readonly _tag: "Services" }>["search"];

/** What the address says of the list, and not of what stands in front of it. */
const filterOf = (search: Search): StaffServiceFilter => Struct.pick(search, Struct.keys(StaffServiceFilter.fields));

export const Services = Html.component({
  name: "Services",
  props: Schema.Struct({ route: StaffRoute.subset(["Services"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    services: { query: ListServices, args: ({ props: { route } }) => ({ query: filterOf(route.search) }) },
    counts: {
      query: CountServices,
      args: ({ props: { route } }) => ({ query: Struct.omit(filterOf(route.search), ["before", "status"]) }),
    },
    places: { query: ListPlaces, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { sales: own, titles } = texts;
      const { edit, saving } = h.props.route.search;
      const filter = filterOf(h.props.route.search);
      const { customerId, orderId, productId, serverId } = filter;
      const states: Readonly<Record<ServiceState, string>> = { ...vocabulary.serviceStatus, ...own.services.states };
      const { products, servers } = Option.getOrElse(AsyncResult.value(h.queries.places), () => ({
        products: [],
        servers: [],
      }));
      const counts = AsyncResult.value(h.queries.counts);
      const parts = [
        FilterText({ label: own.services.search, name: "search", value: filter.search }),
        FilterChoice({
          label: titles.Product,
          name: "productId",
          value: productId,
          options: Array.map(products, ({ id, name }) => ({ value: id, label: words.translate(name) })),
        }),
        FilterChoice({
          label: titles.Server,
          name: "serverId",
          value: serverId,
          options: Array.map(servers, ({ id, name }) => ({ value: id, label: name })),
        }),
        FilterChoice({
          label: own.service.cycle,
          name: "cycle",
          value: filter.cycle,
          options: Array.map(Cycle.literals, (value) => ({ value, label: vocabulary.cycle[value] })),
        }),
        FilterChoice({
          label: own.state,
          name: "status",
          value: filter.status,
          options: Array.map(ServiceState.literals, (value) => ({ value, label: states[value] })),
        }),
      ];
      const titleOf = (service: StaffServiceEntry) =>
        counted(words, serviceTitle(words, texts, service), service.quantity);

      const actions = (chosen: ReadonlyArray<StaffServiceEntry>) => {
        const { currency = null } = chosen[0]?.recurring ?? {};
        const isOne = Array.every(chosen, ({ recurring }) => recurring.currency.code === currency?.code);
        return [
          HoldingsActions(h, {
            props: {
              route: h.props.route,
              services: chosen,
              domains: [],
              currency: isOne ? currency : null,
              customers: Array.dedupe(Array.map(chosen, ({ customer }) => customer.id)),
            },
          }),
        ];
      };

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
                        ? StaffRoute.Services.href({ search: { ...filter, edit: "new" } })
                        : StaffRoute.NewService.href({ params: { id: customerId } }),
                  },
                }),
                visit.sees("EnterHoldings") &&
                  LinkButton(h, { label: titles.EnterHoldings, href: StaffRoute.EnterHoldings.href() }),
                LinkButton(h, {
                  label: texts.reports.exports.export,
                  icon: "download",
                  href: addressIn(visit.site, addresses.staffServices.file({ query: Struct.omit(filter, ["before"]) })),
                }).attrs({ rel: "external", download: "" }),
              ],
            }),
            ForWhom(h, { props: { of: "NewService", isOpen: edit === "new" } }),
            SavedViews(h, {
              props: {
                label: own.state,
                tabs: stateViews(words, {
                  names: {
                    pending: states.pending,
                    failed: states.failed,
                    suspending: states.suspending,
                    suspended: states.suspended,
                    ending: states.ending,
                  },
                  counts: Option.getOrElse(counts, () => ({})),
                  all: Option.getOrUndefined(Option.map(counts, Struct.get("all"))),
                  now: filter.status,
                  href: (status) =>
                    StaffRoute.Services.href({
                      search: { ...Struct.omit(filter, ["before", "status"]), ...(status && { status }) },
                    }),
                }),
                list: "Services",
                asked: { _tag: "Services", filter: Struct.omit(filter, ["before"]) },
                parts,
                saving,
              },
            }),
            Loaded(h, words, h.queries.places, () => Filter(h, ...parts)),
            Selection(h, texts, [customerId, orderId, productId, serverId], StaffRoute.Services.href()),
            Loaded(h, words, h.queries.services, (services) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  {
                    rows: services.entries,
                    name: titleOf,
                    actions: visit.may("services.change") && actions,
                  },
                  List(h, words, {
                    label: titles.Services,
                    rows: services.entries,
                    name: titleOf,
                    title: ({ product, quantity }) => counted(words, words.translate(product), quantity),
                    href: ({ id }) => StaffRoute.Service.href({ params: { id } }),
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(filter)) ? common.nothing : common.notFound,
                    first: { name: titles.Service },
                    about: (row, { domain }) => [
                      domain === null ? null : row.div.class("small faint").children(words.format.host(domain)),
                    ],
                    columns: [
                      {
                        name: titles.Customer,
                        cell: (row, { customer }) => CustomerLink(row, words, visit, customer),
                      },
                      {
                        name: own.state,
                        cell: (row, { hasFailed, overdueSince, status }) =>
                          hasFailed
                            ? Status(row, "bad", states.failed)
                            : status === "active" && overdueSince !== null
                              ? Status(
                                  row,
                                  "bad",
                                  texts.customers.list.late(words.format.count(daysUntil(overdueSince, words.today))),
                                )
                              : ServiceBadge(row, words, status),
                      },
                      { name: titles.Server, cell: (_, { server }) => server?.name ?? null },
                      {
                        name: own.nextDue,
                        cell: (row, { nextDue }) => (nextDue === null ? null : Day(row, words, nextDue)),
                      },
                      {
                        name: own.services.stops,
                        cell: (row, { stopsOn }) =>
                          stopsOn === null ? null : row.span.class("late").children(Day(row, words, stopsOn)),
                      },
                      {
                        name: own.price,
                        isNumber: true,
                        cell: (row, { cycle, recurring }) => Recurring(row, words, recurring, vocabulary.cycle[cycle]),
                      },
                    ],
                  }),
                ),
                Pager(h, words, filter.before, nextOf(services), (more) =>
                  StaffRoute.Services.href({ search: { ...Struct.omit(filter, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListServices.layer, CountServices.layer, ListPlaces.layer]));
