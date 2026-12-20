/** The domains of the customer. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { DomainStatus, isLiveDomain } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListDomains extends UiHttpApi.QueryService<ListDomains>()("customer/ListDomains", {
  ...queries,
  group: "domains",
  endpoint: "list",
}) {}

/** Nobody is asked to look for what they were suspected of. */
const sought = Array.filter(DomainStatus.literals, (status) => status !== "fraud");

export const Domains = Html.component({
  name: "Domains",
  props: Schema.Struct({ route: CustomerRoute.subset(["Domains"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { domains: { query: ListDomains, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { common, vocabulary } = words.messages;
      const { list: own, years: yearsOf } = texts.domains;
      const { before, ...search } = h.props.route.search;
      const mayOrder = visit.session !== null && mayAccess(visit.session, "orders");
      return Page(h, {
        props: { title: texts.titles.Domains },
        view: (page) =>
          h.section.class("stack").children(
            h.div
              .class("row-apart")
              .children(
                page.title(h.h1),
                mayOrder &&
                  h.div
                    .class("row")
                    .children(
                      h.a.class("button").attr("href", CustomerRoute.Renewals.href()).children(texts.titles.Renewals),
                      h.a.class("button").attr("href", CustomerRoute.DomainSearch.href()).children(own.find),
                    ),
              ),
            Filter(
              h,
              words,
              CustomerRoute.Domains.href(),
              FilterText(h, { label: common.search, name: "search", value: search.search }),
              FilterChoice(h, words, {
                label: own.status,
                name: "status",
                value: search.status,
                options: Array.map(sought, (value) => ({
                  value,
                  label: vocabulary.domainStatus[value],
                })),
              }),
            ),
            Loaded(h, words, h.queries.domains, (domains) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: domains.entries,
                  key: ({ id }) => id,
                  empty: search.search === undefined && search.status === undefined ? own.empty : common.notFound,
                  columns: [
                    {
                      name: own.domain,
                      cell: ({ id, name }) =>
                        h.a.attr("href", CustomerRoute.Domain.href({ params: { id } })).children(format.host(name)),
                    },
                    { name: own.status, cell: ({ status }) => DomainBadge(h, words, status) },
                    {
                      name: own.expires,
                      needsName: true,
                      cell: ({ expiresOn }) => (expiresOn === null ? null : Day(h, words, expiresOn)),
                    },
                    {
                      name: own.renewal,
                      cell: ({ autoRenew, status }) =>
                        isLiveDomain(status) ? (autoRenew ? own.automatic : own.ends) : null,
                    },
                    {
                      name: own.price,
                      cell: ({ recurring, years }) =>
                        h.div(
                          h.div(format.money(recurring)),
                          h.div.class("small faint").children(yearsOf(format.count(years))),
                        ),
                      isNumber: true,
                    },
                  ],
                }),
                Pager(h, words, before, nextOf(domains), (more) =>
                  CustomerRoute.Domains.href({ search: { ...search, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListDomains.layer));
