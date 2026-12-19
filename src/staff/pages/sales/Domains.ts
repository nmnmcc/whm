/** The domains of all customers. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterKept, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { DomainStatus } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { CustomerLink, DomainLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Recurring } from "./Recurring.ts";

class ListDomains extends UiHttpApi.QueryService<ListDomains>()("staff/ListDomains", {
  ...queries,
  group: "staffDomains",
  endpoint: "list",
}) {}

export const Domains = Html.component({
  name: "Domains",
  props: Schema.Struct({ route: StaffRoute.subset(["Domains"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { domains: { query: ListDomains, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { sales, titles } = texts;
      const own = sales.domains;
      const { search } = h.props.route;

      return Page(h, {
        props: { title: titles.Domains },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              words,
              StaffRoute.Domains.href(),
              FilterText(h, { label: own.search, name: "search", value: search.search }),
              FilterChoice(h, words, {
                label: sales.state,
                name: "status",
                value: search.status,
                options: Array.map(DomainStatus.literals, (value) => ({
                  value,
                  label: vocabulary.domainStatus[value],
                })),
              }),
              FilterKept(h, "customerId", search.customerId),
              FilterKept(h, "orderId", search.orderId),
            ),
            Selection(h, texts, [search.customerId, search.orderId], StaffRoute.Domains.href()),
            Loaded(h, words, h.queries.domains, (domains) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: domains.entries,
                  key: ({ id }) => id,
                  columns: [
                    { name: titles.Domain, cell: (domain) => DomainLink(h, words, visit, domain) },
                    { name: sales.state, cell: ({ status }) => DomainBadge(h, words, status) },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, visit, customer) },
                    {
                      name: own.expiresOn,
                      needsName: true,
                      cell: ({ expiresOn }) => (expiresOn === null ? null : Day(h, words, expiresOn)),
                    },
                    {
                      name: own.registrar,
                      needsName: true,
                      cell: ({ registrar }) => (registrar === null ? null : moduleName(registrar, words.messages)),
                    },
                    {
                      name: sales.price,
                      isNumber: true,
                      cell: ({ recurring, years }) =>
                        Recurring(h, words, recurring, sales.order.years(words.format.count(years))),
                    },
                  ],
                }),
                Pager(h, words, search.before, nextOf(domains), (more) =>
                  StaffRoute.Domains.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListDomains.layer));
