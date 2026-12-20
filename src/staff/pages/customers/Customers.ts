/** All customers, and the way to find one of them. */
import { Array, Schema, String, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { CustomerBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { CustomerStatus } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListGroups } from "./Groups.ts";

class ListCustomers extends UiHttpApi.QueryService<ListCustomers>()("staff/ListCustomers", {
  ...queries,
  group: "customers",
  endpoint: "list",
}) {}

export const Customers = Html.component({
  name: "Customers",
  props: Schema.Struct({ route: StaffRoute.subset(["Customers"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customers: { query: ListCustomers, args: ({ props }) => ({ query: props.route.search }) },
    groups: { query: ListGroups, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { fields, list } = texts.customers;
      const { before, ...filter } = h.props.route.search;
      const isFiltered = Array.isReadonlyArrayNonEmpty(Struct.keys(filter));
      return Page(h, {
        props: { title: texts.titles.Customers },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: texts.titles.NewCustomer,
              href: StaffRoute.NewCustomer.href(),
            }),
            Loaded(h, words, h.queries.groups, (groups) =>
              Filter(
                h,
                words,
                StaffRoute.Customers.href(),
                FilterText(h, { label: list.search, name: "search", value: filter.search }),
                FilterChoice(h, words, {
                  label: list.status,
                  name: "status",
                  value: filter.status,
                  options: Array.map(CustomerStatus.literals, (value) => ({
                    value,
                    label: vocabulary.customerStatus[value],
                  })),
                }),
                Array.isReadonlyArrayNonEmpty(groups) &&
                  FilterChoice(h, words, {
                    label: fields.group,
                    name: "groupId",
                    value: filter.groupId,
                    options: Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
                  }),
              ),
            ),
            Loaded(h, words, h.queries.customers, (customers) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: customers.entries,
                  key: ({ id }) => id,
                  empty: isFiltered ? common.notFound : common.nothing,
                  columns: [
                    {
                      name: fields.name,
                      cell: ({ company, ...customer }) =>
                        h.div(
                          CustomerLink(h, visit, customer),
                          String.isNonEmpty(company) && h.div.class("small faint").children(company),
                        ),
                    },
                    { name: words.messages.entrance.signIn.email, cell: ({ email }) => email },
                    {
                      name: list.running,
                      cell: ({ services }) => words.format.number(services),
                      isNumber: true,
                      needsName: true,
                    },
                    { name: fields.since, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                    { name: list.status, cell: ({ status }) => CustomerBadge(h, words, status) },
                  ],
                }),
                Pager(h, words, before, nextOf(customers), (more) =>
                  StaffRoute.Customers.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCustomers.layer, ListGroups.layer]));
