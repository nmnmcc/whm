/** All customers, and the way to find one of them. */
import { Array, Equal, Option, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterOrder, FilterText, isSaid } from "#components/Filter";
import { type Column, List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Status, Day, Pager } from "#components/Show";
import { CustomerBadge } from "#components/Status";
import { Words } from "#components/Words";
import {
  type CustomerCounts,
  type CustomerCountsFilter,
  type CustomerEntry,
  CustomerFilter,
  CustomerOrder,
  newFor,
} from "#domain/Accounts";
import { daysUntil } from "#domain/CalendarDate";
import { DuplicateTrait } from "#domain/Duplicates";
import { addressIn } from "#domain/Site";
import { Email } from "#domain/Text";
import { CustomerStatus } from "#domain/Vocabulary";

import { addresses, queries } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Duplicates } from "./Duplicates.ts";
import { ListGroups } from "./Groups.ts";
import { productsIn } from "./Holdings.ts";
import { CustomersActions } from "./ManyCustomers.ts";
import { ListOnline, Online } from "./Online.ts";

class ListCustomers extends UiHttpApi.QueryService<ListCustomers>()("staff/ListCustomers", {
  ...queries,
  group: "customers",
  endpoint: "list",
}) {}

/** How many there are in each part of the list, of those that are looked for. */
class CountCustomers extends UiHttpApi.QueryService<CountCustomers>()("staff/CountCustomers", {
  ...queries,
  group: "customers",
  endpoint: "counts",
}) {}

/** What the list can be narrowed down to besides. */
class ListChoices extends UiHttpApi.QueryService<ListChoices>()("staff/ListCustomerChoices", {
  ...queries,
  group: "customers",
  endpoint: "choices",
}) {}

type Entry = typeof CustomerEntry.Type;
type Search = Extract<StaffRoute, { readonly _tag: "Customers" }>["search"];

/** What stays from one part of the list to the next. */
const describedIn = (search: Search): CustomerCountsFilter =>
  Struct.pick(search, ["country", "dueWithin", "groupId", "productId", "renewal", "search"]);

/** What the address says of the list alone, and not of what stands in front of it or in its place. */
const listedIn = (search: Search) => Struct.pick(search, Struct.keys(CustomerFilter.fields));

/** What makes a part of the list. */
type Part = Pick<Search, "joinedWithin" | "owing" | "status">;

/** For how many days people ask what has to be paid, or who is new. */
const spans = [7, 14, 30, 60, 90];

const isAddress = Schema.is(Email);

const inDays = (days: number | undefined) => (days === undefined ? undefined : `${days}`);

export const Customers = Html.component({
  name: "Customers",
  props: Schema.Struct({ route: StaffRoute.subset(["Customers"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customers: {
      query: ListCustomers,
      args: ({ props: { route } }) => (route.search.view === undefined ? { query: listedIn(route.search) } : undefined),
    },
    counts: { query: CountCustomers, args: ({ props: { route } }) => ({ query: describedIn(route.search) }) },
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
      const { duplicates: own, fields, list, totals } = texts.customers;
      const { search } = h.props.route;
      const { before, saving, view: shownNow } = search;
      const filter = Struct.omit(listedIn(search), ["before"]);
      const sorting = CustomerOrder.sorting(search);
      const isFiltered = Array.isReadonlyArrayNonEmpty(Struct.keys(Struct.omit(filter, ["order"])));
      const groupsNow = Option.getOrElse(AsyncResult.value(h.queries.groups), Array.empty);
      const { countries, products } = Option.getOrElse(AsyncResult.value(h.queries.choices), () => ({
        countries: [],
        products: [],
      }));
      const looking = FilterText({ label: list.search, name: "search", value: filter.search });
      const where = FilterChoice({
        label: common.country,
        name: "country",
        value: filter.country,
        options: Array.sortWith(
          Array.map(countries, (value) => ({ value, label: words.format.country(value) })),
          Struct.get("label"),
          words.format.order,
        ),
      });
      const parts = [
        looking,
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
        where,
      ];
      const within = Array.map(spans, (days) => ({
        value: `${days}`,
        label: list.dueIn(words.format.count(days)),
      }));
      // Few ask for these, so that they are only there once somebody has.
      const rare = [
        ...(visit.may("billing")
          ? [
              FilterChoice({
                label: fields.unpaid,
                name: "owing",
                value: filter.owing,
                options: [
                  { value: "any", label: list.owing },
                  { value: "overdue", label: totals.standing.overdue },
                ],
              }),
            ]
          : []),
        FilterChoice({
          label: fields.since,
          name: "joinedWithin",
          value: inDays(filter.joinedWithin),
          options: Array.map(spans, (days) => ({ value: `${days}`, label: list.joinedIn(words.format.count(days)) })),
        }),
        ...(visit.may("services")
          ? [
              FilterChoice({ label: list.due, name: "dueWithin", value: inDays(filter.dueWithin), options: within }),
              FilterChoice({
                label: texts.sales.domain.autoRenew,
                name: "renewal",
                value: filter.renewal,
                options: [{ value: "off", label: texts.sales.domain.isOff }],
              }),
            ]
          : []),
      ];

      const counts = AsyncResult.value(h.queries.counts);
      const described = describedIn(search);
      const now: Part = Struct.pick(filter, ["joinedWithin", "owing", "status"]);
      const tab = (name: keyof Omit<CustomerCounts, "duplicates">, label: string, part: Part) => ({
        label,
        count: Option.getOrUndefined(
          Option.flatMap(counts, (all) => Option.map(Option.fromUndefinedOr(all[name]), words.format.number)),
        ),
        isCurrent: shownNow === undefined && Equal.equals(now, part),
        href: StaffRoute.Customers.href({ search: { ...described, ...part } }),
      });
      const tabs = [
        tab("all", common.all, {}),
        ...(visit.may("billing") ? [tab("overdue", totals.standing.overdue, { owing: "overdue" })] : []),
        tab("recent", list.fresh, { joinedWithin: newFor }),
        {
          label: own.title,
          count: Option.getOrUndefined(Option.map(counts, ({ duplicates }) => words.format.number(duplicates))),
          isCurrent: shownNow === "double",
          href: StaffRoute.Customers.href({
            search: { ...Struct.pick(search, ["country", "search"]), view: "double" },
          }),
        },
        tab("inactive", vocabulary.customerStatus.inactive, { status: "inactive" }),
        tab("closed", vocabulary.customerStatus.closed, { status: "closed" }),
        {
          label: texts.overview.online.customers,
          count: Option.getOrUndefined(
            Option.map(AsyncResult.value(h.queries.online), ({ count }) => words.format.number(count)),
          ),
          isCurrent: shownNow === "online",
          href: StaffRoute.Customers.href({ search: { view: "online" } }),
        },
      ];
      const isTab = Array.some(tabs, ({ isCurrent }) => isCurrent);

      const isNobody = Option.exists(AsyncResult.value(h.queries.customers), ({ entries }) =>
        Array.isReadonlyArrayEmpty(entries),
      );
      const add = {
        label: texts.titles.NewCustomer,
        href: StaffRoute.NewCustomer.href({
          // Whoever was looked for by an address and is not there is the one to add.
          search: isAddress(filter.search) ? { email: filter.search } : {},
        }),
        look: "main",
        icon: "add",
      } as const;
      const exported = LinkButton(h, {
        label: texts.reports.exports.export,
        icon: "download",
        href: addressIn(visit.site, addresses.customers.file({ query: Struct.omit(filter, ["order"]) })),
      }).attr("rel", "external");
      const holdings: ReadonlyArray<Column<Entry, "nextDue">> = visit.may("services")
        ? [
            {
              name: texts.customers.views.holdings,
              cell: (_, { holdings: theirs }) =>
                theirs === undefined || Array.isReadonlyArrayEmpty(theirs.products)
                  ? null
                  : words.format.list(productsIn(words, theirs.products)),
            },
            {
              name: list.due,
              by: "nextDue",
              cell: (row, { holdings: theirs }) =>
                theirs === undefined || theirs.nextDue === null ? null : Day(row, words, theirs.nextDue),
            },
          ]
        : [];
      const debts: ReadonlyArray<Column<Entry, "owed">> = visit.may("billing")
        ? [
            {
              name: fields.unpaid,
              by: "owed",
              isNumber: true,
              cell: (row, { debt }) =>
                debt === undefined || debt.owed.amount === 0
                  ? null
                  : row.span.class(debt.overdueSince !== null && "late").children(words.format.money(debt.owed)),
            },
          ]
        : [];
      return Page(h, {
        props: { title: texts.titles.Customers },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              // Where nobody is found, the way on stands in the empty list.
              actions: [!isNobody && Opening(h, { props: add }), exported],
            }),
            SavedViews(h, {
              props: {
                label: list.status,
                tabs,
                list: "Customers",
                asked: shownNow === undefined ? { _tag: "Customers", filter } : null,
                parts: [...parts, ...rare],
                saving,
              },
            }),
            shownNow === "online" && Online(h, {}),
            shownNow === "double" &&
              h.div.class("stack").children(
                Filter(
                  h,
                  looking,
                  FilterChoice({
                    label: own.found,
                    name: "trait",
                    value: search.trait,
                    options: Array.map(DuplicateTrait.literals, (value) => ({ value, label: own.traits[value] })),
                  }),
                  where,
                  FilterChoice({
                    label: list.status,
                    name: "state",
                    value: search.state,
                    none: own.open,
                    options: [{ value: "ignored", label: own.ignored }],
                  }),
                ),
                Duplicates(h, { props: { route: h.props.route } }),
              ),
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
                      ...(isTab ? [] : Array.filter(rare, isSaid)),
                      FilterOrder(sorting, {
                        name: fields.name,
                        ...(visit.may("services") ? { nextDue: list.due } : {}),
                        lastSignIn: fields.lastLogin,
                        ...(visit.may("billing") ? { owed: fields.unpaid } : {}),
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
                          actions: (chosen) => [
                            Array.isReadonlyArrayNonEmpty(chosen) &&
                              CustomersActions(h, { props: { route: h.props.route, chosen, groups } }),
                          ],
                        },
                        List(h, words, {
                          label: texts.titles.Customers,
                          rows: entries,
                          name: ({ name }) => name,
                          href: ({ id }) => StaffRoute.Customer.href({ params: { id } }),
                          sorting,
                          empty: isFiltered ? common.notFound : common.nothing,
                          add,
                          first: { name: texts.titles.Customer, by: "name" },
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
                              name: common.country,
                              cell: (_, { country }) => (country === null ? null : words.format.country(country)),
                            },
                            ...holdings,
                            {
                              name: fields.lastLogin,
                              by: "lastSignIn",
                              cell: (row, { lastLoginAt }) =>
                                lastLoginAt === null ? fields.never : Day(row, words, words.format.dayOf(lastLoginAt)),
                            },
                            {
                              name: list.status,
                              cell: (row, { debt, status }) =>
                                debt === undefined || debt.overdueSince === null
                                  ? CustomerBadge(row, words, status)
                                  : Status(
                                      row,
                                      "bad",
                                      list.late(words.format.count(daysUntil(debt.overdueSince, words.today))),
                                    ),
                            },
                            ...debts,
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
    Component.provide([
      ListCustomers.layer,
      ListChoices.layer,
      ListGroups.layer,
      CountCustomers.layer,
      ListOnline.layer,
    ]),
  );
