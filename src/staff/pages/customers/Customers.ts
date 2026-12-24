/** All customers, and the way to find one of them. */
import { Array, Option, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterOrder, FilterText, isSaid } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Several } from "#components/Several";
import { Status, Day, Pager } from "#components/Show";
import { CustomerBadge } from "#components/Status";
import { Words } from "#components/Words";
import { CustomerOrder } from "#domain/Accounts";
import { addressIn } from "#domain/Site";
import { CustomerStatus } from "#domain/Vocabulary";

import { addresses, queries } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../../Waiting.ts";
import { Grouping } from "./Grouping.ts";
import { ListGroups } from "./Groups.ts";
import { ListOnline, Online } from "./Online.ts";

class ListCustomers extends UiHttpApi.QueryService<ListCustomers>()("staff/ListCustomers", {
  ...queries,
  group: "customers",
  endpoint: "list",
}) {}

/** What the list can be narrowed down to besides. */
class ListChoices extends UiHttpApi.QueryService<ListChoices>()("staff/ListCustomerChoices", {
  ...queries,
  group: "customers",
  endpoint: "choices",
}) {}

/** Within how many days people ask what has to be paid. */
const soon = [7, 14, 30, 60, 90];

export const Customers = Html.component({
  name: "Customers",
  props: Schema.Struct({ route: StaffRoute.subset(["Customers"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customers: {
      query: ListCustomers,
      args: ({ props: { route } }) =>
        route.search.view === undefined ? { query: Struct.omit(route.search, ["saving", "view"]) } : undefined,
    },
    counts: { query: GetCounts, args: () => ({}) },
    online: { query: ListOnline, args: () => ({}) },
    choices: { query: ListChoices, args: () => ({}) },
    groups: { query: ListGroups, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { customer: about, fields, list, totals } = texts.customers;
      const { search } = h.props.route;
      const { before, saving, view: shownNow, ...filter } = search;
      const sorting = CustomerOrder.sorting(search);
      const isFiltered = Array.isReadonlyArrayNonEmpty(Struct.keys(Struct.omit(filter, ["order"])));
      const groupsNow = Option.getOrElse(AsyncResult.value(h.queries.groups), Array.empty);
      const { countries, products } = Option.getOrElse(AsyncResult.value(h.queries.choices), () => ({
        countries: [],
        products: [],
      }));
      const parts = [
        FilterText({ label: list.search, name: "search", value: filter.search }),
        FilterChoice({
          label: list.status,
          name: "status",
          value: filter.status,
          options: [
            { value: "open", label: list.open },
            ...Array.map(CustomerStatus.literals, (value) => ({ value, label: vocabulary.customerStatus[value] })),
          ],
        }),
        FilterChoice({
          label: fields.unpaid,
          name: "owing",
          value: filter.owing,
          options: [
            { value: "any", label: list.owing },
            { value: "overdue", label: totals.standing.overdue },
          ],
        }),
        FilterChoice({
          label: fields.group,
          name: "groupId",
          value: filter.groupId,
          options: Array.map(groupsNow, ({ id, name }) => ({ value: id, label: name })),
        }),
        FilterChoice({
          label: list.product,
          name: "productId",
          value: filter.productId,
          options: Array.map(products, ({ id, name }) => ({ value: id, label: words.translate(name) })),
        }),
        FilterChoice({
          label: common.country,
          name: "country",
          value: filter.country,
          options: Array.sortWith(
            Array.map(countries, (value) => ({ value, label: words.format.country(value) })),
            Struct.get("label"),
            words.format.order,
          ),
        }),
      ];
      // Few ask for these, so that they are only there once somebody has.
      const rare = [
        FilterChoice({
          label: list.due,
          name: "dueWithin",
          value: filter.dueWithin === undefined ? undefined : `${filter.dueWithin}`,
          options: Array.map(soon, (days) => ({ value: `${days}`, label: list.dueIn(words.format.count(days)) })),
        }),
        FilterChoice({
          label: texts.sales.domain.autoRenew,
          name: "renewal",
          value: filter.renewal,
          options: [{ value: "off", label: texts.sales.domain.isOff }],
        }),
      ];
      return Page(h, {
        props: { title: texts.titles.Customers },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: texts.titles.NewCustomer,
              href: StaffRoute.NewCustomer.href(),
            }),
            SavedViews(h, {
              props: {
                label: list.status,
                tabs: [
                  ...Array.map(
                    stateViews(words, {
                      names: vocabulary.customerStatus,
                      counts: Option.match(AsyncResult.value(h.queries.counts), {
                        onNone: () => ({}),
                        onSome: ({ activeCustomers }) => ({ active: activeCustomers }),
                      }),
                      now: filter.status,
                      href: (status) =>
                        StaffRoute.Customers.href({
                          search: { ...Struct.omit(filter, ["status"]), ...(status === undefined ? {} : { status }) },
                        }),
                    }),
                    (view) => ({ ...view, isCurrent: view.isCurrent && shownNow === undefined }),
                  ),
                  {
                    label: texts.overview.online.customers,
                    count: Option.getOrUndefined(
                      Option.map(AsyncResult.value(h.queries.online), ({ count }) => words.format.number(count)),
                    ),
                    isCurrent: shownNow === "online",
                    href: StaffRoute.Customers.href({ search: { view: "online" } }),
                  },
                ],
                list: "Customers",
                asked: shownNow === undefined ? { _tag: "Customers", filter } : null,
                parts: [...parts, ...rare],
                saving,
              },
            }),
            shownNow === "online" && Online(h, {}),
            shownNow === undefined &&
              Loaded(h, words, h.queries.groups, (groups) =>
                h.div.class("stack").children(
                  Loaded(h, words, h.queries.choices, () =>
                    Filter(
                      h,
                      // Where there is nothing to choose from, there is no choice.
                      ...Array.filter(
                        parts,
                        (part) => part._tag !== "Choice" || part.options.length > (part.name === "country" ? 1 : 0),
                      ),
                      ...Array.filter(rare, isSaid),
                      FilterOrder(sorting, {
                        name: fields.name,
                        lastSignIn: fields.lastLogin,
                        since: fields.since,
                        owed: fields.unpaid,
                      }),
                    ),
                  ),
                  Loaded(h, words, h.queries.customers, ({ entries, next }) =>
                    h.div.class("stack").children(
                      Several(
                        h,
                        words,
                        {
                          rows: entries,
                          name: ({ name }) => name,
                          actions: (chosen) => {
                            const customers = Array.map(chosen, Struct.get("id"));
                            return [
                              visit.sees("Mailings") &&
                                LinkButton(h, {
                                  label: about.write,
                                  icon: "mail",
                                  look: "text",
                                  href: StaffRoute.Mailings.href({ search: { customers } }),
                                }),
                              visit.may("customers.change") && Grouping(h, { props: { customers, groups } }),
                              LinkButton(h, {
                                label: texts.reports.exports.download,
                                icon: "download",
                                look: "text",
                                href: addressIn(visit.site, addresses.customers.file({ query: { customers } })),
                              }).attr("rel", "external"),
                            ];
                          },
                        },
                        List(h, words, {
                          label: texts.titles.Customers,
                          rows: entries,
                          name: ({ name }) => name,
                          href: ({ id }) => StaffRoute.Customer.href({ params: { id } }),
                          sorting,
                          empty: isFiltered ? common.notFound : common.nothing,
                          first: { name: fields.name, by: "name" },
                          about: (row, { company, email }) => [
                            row.div.class("small faint").children(email),
                            String.isNonEmpty(company) ? row.div.class("small faint").children(company) : null,
                          ],
                          columns: [
                            {
                              name: fields.group,
                              cell: (row, { group }) => (group === null ? null : GroupTag(row, group)),
                            },
                            {
                              name: list.running,
                              isNumber: true,
                              cell: (_, { services }) => words.format.number(services),
                            },
                            {
                              name: fields.lastLogin,
                              by: "lastSignIn",
                              cell: (row, { lastLoginAt }) =>
                                lastLoginAt === null ? fields.never : Day(row, words, words.format.dayOf(lastLoginAt)),
                            },
                            {
                              name: fields.since,
                              by: "since",
                              cell: (row, { createdAt }) => Day(row, words, words.format.dayOf(createdAt)),
                            },
                            {
                              name: list.status,
                              cell: (row, { isOverdue, status }) =>
                                isOverdue
                                  ? Status(row, "bad", totals.standing.overdue)
                                  : CustomerBadge(row, words, status),
                            },
                            {
                              name: fields.unpaid,
                              by: "owed",
                              isNumber: true,
                              cell: (row, { isOverdue, owed }) =>
                                owed.amount === 0
                                  ? null
                                  : row.span.class(isOverdue && "late").children(words.format.money(owed)),
                            },
                          ],
                        }),
                      ),
                      Pager(h, words, before, next ?? undefined, (more) =>
                        StaffRoute.Customers.href({ search: { ...filter, ...more } }),
                      ),
                    ),
                  ),
                ),
              ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([ListCustomers.layer, ListChoices.layer, ListGroups.layer, GetCounts.layer, ListOnline.layer]),
  );
