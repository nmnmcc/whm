/** The credit of all customers: who has how much, from where, and what takes it next. Below that is how it has changed. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterOrder, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { currencies } from "#components/Profile";
import { Head, Part } from "#components/Record";
import { Several } from "#components/Several";
import { Day, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { type CreditHolding, CreditOrder, CreditReason, CreditSource, kindOf } from "#domain/Credit";
import type { CustomerId } from "#domain/Ids";
import { addressIn } from "#domain/Site";
import { creditContents } from "#localization/Cells";

import { addresses, queries } from "../../Client.ts";
import { changerOf } from "../../Crediting.ts";
import { ForWhom } from "../../ForWhom.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "staffBilling";

class ListHoldings extends UiHttpApi.QueryService<ListHoldings>()("staff/ListCreditHoldings", {
  ...queries,
  group,
  endpoint: "creditHoldings",
}) {}
class SumCredit extends UiHttpApi.QueryService<SumCredit>()("staff/SumCredit", {
  ...queries,
  group,
  endpoint: "creditSums",
}) {}
class ListMoves extends UiHttpApi.QueryService<ListMoves>()("staff/ListCreditMoves", {
  ...queries,
  group,
  endpoint: "creditMoves",
}) {}

/** Whoever has credit has one line. */
type Row = CreditHolding & { readonly id: CustomerId };
const nameOf = ({ customer }: Row) => customer.name;

export const Credits = Html.component({
  name: "Credits",
  props: Schema.Struct({ route: StaffRoute.subset(["Credits"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    sums: { query: SumCredit, args: () => ({}) },
    holdings: {
      query: ListHoldings,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["changesBefore", "edit"]) }),
    },
    moves: {
      query: ListMoves,
      args: ({
        props: {
          route: { search },
        },
      }) => ({
        query: {
          ...Struct.omit(search, ["before", "changesBefore", "edit", "order"]),
          ...(search.changesBefore === undefined ? {} : { before: search.changesBefore }),
        },
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document, vocabulary } = messages;
      const { billing, customers, titles } = texts;
      const { credits: own } = billing;
      const { credit } = customers;
      const { edit, ...search } = h.props.route.search;
      const sorting = CreditOrder.sorting(search);
      const isNarrowed = search.search !== undefined || search.kind !== undefined || search.currency !== undefined;

      /** For what staff gave it, or else where it is from. */
      const sourceOf = ({ cause, source }: CreditHolding) =>
        cause === null ? vocabulary.creditKind[kindOf(source)] : vocabulary.creditCause[cause];

      const use = ({ next }: CreditHolding) => {
        if (next === null) return null;
        if (next._tag === "ByHand") return own.byHand;
        return next._tag === "Renewal"
          ? Day(h, words, next.on)
          : h.a.attr("href", StaffRoute.Invoice.href({ params: { id: next.id } })).children(own.draft);
      };

      return Page(h, {
        props: { title: titles.Credits },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: {
                    label: credit.change,
                    look: "main",
                    needs: "billing.change",
                    href: StaffRoute.Credits.href({ search: { ...search, edit: "new" } }),
                  },
                }),
                visit.sees("Reports") &&
                  LinkButton(h, {
                    label: texts.reports.download,
                    icon: "download",
                    href: addressIn(visit.site, addresses.reports.file({ params: { name: "credit" }, query: {} })),
                  }).attrs({ rel: "external", download: "" }),
              ],
            }),
            ForWhom(h, { props: { of: "CustomerCredit", isOpen: edit === "new" } }),
            Loaded(h, words, h.queries.sums, (sums) =>
              h.ul.class("tiles").children(
                ...Array.map(
                  [
                    [own.converted, format.money(sums.credit)],
                    [titles.Customers, format.number(sums.customers)],
                    [own.added, format.money(sums.added)],
                    [own.used, format.money(sums.used)],
                  ] as const,
                  ([name, value]) =>
                    h.li
                      .key(name)
                      .class("tile")
                      .children(h.span.class("faint").children(name), h.span.class("figure").children(value)),
                ),
              ),
            ),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: search.search }),
              FilterChoice({
                label: own.source,
                name: "kind",
                value: search.kind,
                options: Array.map(CreditSource.literals, (value) => ({ value, label: vocabulary.creditKind[value] })),
              }),
              visit.site.currencies.length > 1 &&
                FilterChoice({
                  label: billing.balances.currency,
                  name: "currency",
                  value: search.currency,
                  options: currencies(words, visit.site.currencies),
                }),
              FilterOrder(sorting, {
                name: titles.Customer,
                changedOn: own.changedOn,
                credit: titles.CustomerCredit,
              }),
            ),
            Loaded(h, words, h.queries.holdings, ({ entries, next, sums }) => {
              const rows = Array.map(entries, (entry): Row => ({ ...entry, id: entry.customer.id }));
              return h.div.class("stack").children(
                Several(
                  h,
                  words,
                  { rows, name: nameOf, actions: false },
                  List(h, words, {
                    label: titles.Credits,
                    rows,
                    name: nameOf,
                    href: ({ id }) => StaffRoute.CustomerCredit.href({ params: { id } }),
                    sorting,
                    empty: isNarrowed ? common.notFound : own.none,
                    first: { name: titles.Customer, by: "name" },
                    total: sums,
                    columns: [
                      { name: own.source, cell: (_, entry) => sourceOf(entry) },
                      {
                        name: credit.reason,
                        cell: (_, { source }) => CreditReason.match(source, messages.credit(format)),
                      },
                      {
                        name: own.changedOn,
                        by: "changedOn",
                        cell: (row, { changedOn }) => Day(row, words, changedOn),
                      },
                      { name: own.next, cell: (_, entry) => use(entry) },
                      {
                        name: titles.CustomerCredit,
                        by: "credit",
                        isNumber: true,
                        cell: (_, entry) => format.money(entry.credit),
                      },
                    ],
                  }),
                ),
                Pager(h, words, search.before, next ?? undefined, (more) =>
                  StaffRoute.Credits.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              );
            }),
            Part(
              h,
              { title: own.moves },
              Loaded(h, words, h.queries.moves, (moves) =>
                h.div.class("stack").children(
                  Table(h, words, {
                    rows: moves.entries,
                    key: ({ id }) => id,
                    empty: { add: null },
                    columns: [
                      { name: credit.date, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                      {
                        name: titles.Customer,
                        isName: true,
                        cell: ({ customer }) => CustomerLink(h, words, visit, customer),
                      },
                      {
                        name: own.what,
                        cell: ({ paidBy, reason }) =>
                          creditContents(words, words.naming, { invoice: null, paidBy, reason }),
                      },
                      { name: credit.by, cell: (move) => changerOf(words, move, move.customer.name) },
                      { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
                    ],
                  }),
                  Pager(h, words, search.changesBefore, nextOf(moves), ({ before }) =>
                    StaffRoute.Credits.href({
                      search: {
                        ...Struct.omit(search, ["changesBefore"]),
                        ...(before === undefined ? {} : { changesBefore: before }),
                      },
                    }),
                  ),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListHoldings.layer, SumCredit.layer, ListMoves.layer]));
