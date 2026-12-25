/** The domains of all customers. */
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
import { DomainBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Within } from "#components/Views";
import { Words } from "#components/Words";
import { DomainStatus } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { CustomerLink, DomainLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../../Waiting.ts";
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
  queries: {
    domains: { query: ListDomains, args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["edit"]) }) },
    counts: { query: GetCounts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { sales, titles } = texts;
      const own = sales.domains;
      const { edit, ...search } = h.props.route.search;

      return Page(h, {
        props: { title: titles.Domains },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: {
                    label: titles.NewDomain,
                    needs: "services.change",
                    href:
                      search.customerId === undefined
                        ? StaffRoute.Domains.href({ search: { ...search, edit: "new" } })
                        : StaffRoute.NewDomain.href({ params: { id: search.customerId } }),
                  },
                }),
              ],
            }),
            ForWhom(h, { props: { of: "NewDomain", isOpen: edit === "new" } }),
            Within(
              h,
              sales.state,
              stateViews(words, {
                names: { active: vocabulary.domainStatus.active },
                counts: Option.match(AsyncResult.value(h.queries.counts), {
                  onNone: () => ({}),
                  onSome: ({ activeDomains }) => (activeDomains === undefined ? {} : { active: activeDomains }),
                }),
                now: search.status,
                href: (status) =>
                  StaffRoute.Domains.href({
                    search: {
                      ...Struct.omit(search, ["before", "status"]),
                      ...(status === undefined ? {} : { status }),
                    },
                  }),
              }),
            ),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: search.search }),
              FilterChoice({
                label: sales.state,
                name: "status",
                value: search.status,
                options: Array.map(DomainStatus.literals, (value) => ({
                  value,
                  label: vocabulary.domainStatus[value],
                })),
              }),
            ),
            Selection(h, texts, [search.customerId, search.orderId], StaffRoute.Domains.href()),
            Loaded(h, words, h.queries.domains, (domains) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: domains.entries,
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    { name: titles.Domain, cell: (domain) => DomainLink(h, words, visit, domain) },
                    { name: sales.state, cell: ({ status }) => DomainBadge(h, words, status) },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    {
                      name: own.expiresOn,
                      cell: ({ expiresOn }) => (expiresOn === null ? null : Day(h, words, expiresOn)),
                    },
                    {
                      name: own.registrar,
                      cell: ({ registrar }) => (registrar === null ? null : moduleName(registrar, words.naming)),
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
  .pipe(Component.provide([ListDomains.layer, GetCounts.layer]));
