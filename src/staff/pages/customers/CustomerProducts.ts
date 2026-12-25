/** Everything that a customer has or had in one list, what staff do with several of it at once, and what it costs. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Several } from "#components/Several";
import { Day, Pager } from "#components/Show";
import { DomainBadge, ServiceBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { type CustomerProduct, CustomerProductFilter, CustomerProductKind, termOf } from "#domain/CustomerProducts";
import type { Term } from "#domain/Reports";
import { moduleName } from "#localization/Cells";
import { counted } from "#localization/Counted";

import { queries } from "../../Client.ts";
import { serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { planText } from "../billing/BillableFields.ts";
import { HoldingsActions } from "../sales/ManyHoldings.ts";
import { Recurring } from "../sales/Recurring.ts";
import { CustomerActions } from "./CustomerActions.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";
import { ListCustomerBillables } from "./Records.ts";

class ListProducts extends UiHttpApi.QueryService<ListProducts>()("staff/ListCustomerProducts", {
  ...queries,
  group: "holdings",
  endpoint: "ofCustomer",
}) {}
class SumProducts extends UiHttpApi.QueryService<SumProducts>()("staff/SumCustomerProducts", {
  ...queries,
  group: "holdings",
  endpoint: "summary",
}) {}

type Search = Extract<StaffRoute, { readonly _tag: "CustomerProducts" }>["search"];

/** What the address says of the list, and not of what stands in front of it. */
const filterOf = (search: Search): CustomerProductFilter =>
  Struct.pick(search, Struct.keys(CustomerProductFilter.fields));

export const CustomerProducts = Html.component({
  name: "CustomerProducts",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerProducts"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    products: {
      query: ListProducts,
      args: ({ props: { route } }) => ({ params: route.params, query: filterOf(route.search) }),
    },
    summary: {
      query: SumProducts,
      args: ({ props: { route } }) => ({
        params: route.params,
        query: Struct.omit(filterOf(route.search), ["before", "part"]),
      }),
    },
    held: {
      query: ListCustomerBillables,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Billables") ? { query: { customerId: route.params.id, state: "held" as const } } : undefined,
    },
    planned: {
      query: ListCustomerBillables,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Billables") ? { query: { customerId: route.params.id, state: "planned" as const } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { customers, sales, titles } = texts;
      const own = customers.products;
      const { params, search } = h.props.route;
      const filter = filterOf(search);
      const summary = AsyncResult.value(h.queries.summary);
      const at = (asked: CustomerProductFilter) => StaffRoute.CustomerProducts.href({ params, search: asked });

      const kinds: Readonly<Record<CustomerProductKind, string>> = {
        service: titles.Service,
        addon: own.addon,
        domain: titles.Domain,
      };
      const every = (term: Term) =>
        typeof term === "number" ? sales.order.years(format.count(term)) : vocabulary.cycle[term];
      const isAutomatic = (does: boolean | null) => (does === null ? null : does ? common.yes : common.no);

      const nameOf = (product: CustomerProduct) =>
        product._tag === "Domain"
          ? format.host(product.name)
          : counted(words, serviceTitle(words, texts, product), product.quantity);

      const billables =
        visit.sees("Billables") &&
        Part(
          h,
          {
            title: titles.Billables,
            more: h.div
              .class("row")
              .children(
                h.a.attr("href", StaffRoute.Billables.href({ search: { customerId: params.id } })).children(common.all),
                visit.sees("NewBillable") &&
                  h.a.attr("href", StaffRoute.NewBillable.href({ params })).children(titles.NewBillable),
              ),
          },
          Loaded(h, words, AsyncResult.all({ held: h.queries.held, planned: h.queries.planned }), ({ held, planned }) =>
            Array.isReadonlyArrayEmpty([...held.entries, ...planned.entries])
              ? h.p.class("faint").children(common.nothing)
              : h.ul
                  .class("brief")
                  .children(
                    ...Array.map([...held.entries, ...planned.entries], ({ cost, description, id, plan }) =>
                      h.li
                        .key(id)
                        .children(
                          h.div.children(
                            h.a.attr("href", StaffRoute.Billable.href({ params: { id } })).children(description),
                            h.div.class("faint small").children(planText({ texts, words }, plan)),
                          ),
                          h.span.class("number").children(format.money(cost)),
                        ),
                    ),
                  ),
          ),
        );

      const sum = Loaded(h, words, h.queries.summary, ({ recurring, yearly }) =>
        Part(
          h,
          { title: sales.sell.sum },
          h.ul
            .class("brief")
            .children(
              ...Array.map(recurring, ({ amount, term }) =>
                h.li
                  .key(`${term}`)
                  .children(h.span(every(term)), h.span.class("number").children(format.money(amount))),
              ),
            ),
          h.p
            .class("sum-total")
            .children(h.strong(own.yearly), h.strong.class("figure").children(format.money(yearly))),
        ),
      );

      return CustomerPage(
        h,
        h.reads,
        h.queries.customer,
        "CustomerProducts",
        () =>
          h.div.class("stack").children(
            Views(
              h,
              sales.state,
              stateViews(words, {
                names: own.parts,
                counts: Option.getOrElse(Option.map(summary, Struct.get("counts")), () => ({})),
                all: Option.getOrUndefined(Option.map(summary, ({ counts }) => counts.all)),
                now: filter.part,
                href: (part) => at({ ...Struct.omit(filter, ["before", "part"]), ...(part && { part }) }),
              }),
            ),
            Loaded(h, words, h.queries.summary, ({ cycles, registrars, servers }) =>
              Filter(
                h,
                FilterText({ label: own.search, name: "search", value: filter.search }),
                FilterChoice({
                  label: own.kind,
                  name: "kind",
                  value: filter.kind,
                  options: Array.map(CustomerProductKind.literals, (value) => ({ value, label: kinds[value] })),
                }),
                FilterChoice({
                  label: titles.Server,
                  name: "at",
                  value: filter.at,
                  options: [
                    ...Array.map(servers, ({ id, name }) => ({ value: id, label: name })),
                    ...Array.map(registrars, (name) => ({ value: name, label: moduleName(name, words.naming) })),
                  ],
                }),
                FilterChoice({
                  label: sales.service.cycle,
                  name: "cycle",
                  value: filter.cycle,
                  options: Array.map(cycles, (value) => ({ value, label: vocabulary.cycle[value] })),
                }),
              ),
            ),
            Loaded(h, words, h.queries.products, (products) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  {
                    rows: products.entries,
                    name: (product) => nameOf(product),
                    actions:
                      visit.may("services.change") &&
                      ((chosen) => [
                        HoldingsActions(h, {
                          props: {
                            route: h.props.route,
                            customers: [],
                            services: Array.filter(chosen, (each) => each._tag === "Service"),
                            domains: Array.flatMap(chosen, (each) => (each._tag === "Domain" ? [each.id] : [])),
                            // All of one customer costs in one currency.
                            currency: Option.getOrNull(
                              Option.map(Array.head(chosen), ({ recurring }) => recurring.currency),
                            ),
                          },
                        }),
                      ]),
                  },
                  List(h, words, {
                    label: titles.CustomerProducts,
                    rows: products.entries,
                    name: nameOf,
                    title: (product) =>
                      product._tag === "Domain"
                        ? titles.Domain
                        : counted(words, words.translate(product.product), product.quantity),
                    href: (product) =>
                      product._tag === "Domain"
                        ? StaffRoute.Domain.href({ params: { id: product.id } })
                        : StaffRoute.Service.href({ params: { id: product.id } }),
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(filter)) ? common.nothing : common.notFound,
                    first: { name: titles.Product },
                    about: (row, product) => {
                      const host = product._tag === "Domain" ? product.name : product.domain;
                      return [host === null ? null : row.div.class("small faint").children(format.host(host))];
                    },
                    columns: [
                      {
                        name: titles.Server,
                        cell: (_, product) =>
                          product._tag === "Service"
                            ? (product.server?.name ?? null)
                            : product.registrar === null
                              ? null
                              : moduleName(product.registrar, words.naming),
                      },
                      { name: own.startedOn, cell: (row, { startedOn }) => Day(row, words, startedOn) },
                      {
                        name: sales.nextDue,
                        cell: (row, { endedOn, nextDue }) =>
                          nextDue === null || endedOn !== null ? null : Day(row, words, nextDue),
                      },
                      {
                        name: sales.services.stops,
                        cell: (row, product) =>
                          product._tag === "Domain" || product.stopsOn === null
                            ? null
                            : row.span.class("late").children(Day(row, words, product.stopsOn)),
                      },
                      {
                        name: sales.domain.autoRenew,
                        cell: (_, { autoRenew, endedOn }) => (endedOn === null ? isAutomatic(autoRenew) : null),
                      },
                      {
                        name: sales.state,
                        cell: (row, product) =>
                          row.div(
                            product._tag === "Domain"
                              ? DomainBadge(row, words, product.status)
                              : ServiceBadge(row, words, product.status),
                            product.endedOn !== null &&
                              row.div.class("small faint").children(Day(row, words, product.endedOn)),
                          ),
                      },
                      {
                        name: sales.price,
                        isNumber: true,
                        cell: (row, product) =>
                          Recurring(
                            row,
                            words,
                            product.recurring,
                            every(product._tag === "Domain" ? termOf(product.years) : product.cycle),
                          ),
                      },
                    ],
                  }),
                ),
                Pager(h, words, filter.before, nextOf(products), (more) =>
                  at({ ...Struct.omit(filter, ["before"]), ...more }),
                ),
              ),
            ),
            h.div.class("parts").children(billables, sum),
          ),
        (found) => CustomerActions(h, { props: found }),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, ListProducts.layer, SumProducts.layer, ListCustomerBillables.layer]));
