/** What staff want to be paid for that is no service, of all customers or of one: first what nobody has planned. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterOrder, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { currencies } from "#components/Profile";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Pager, Status } from "#components/Show";
import { Words } from "#components/Words";
import { type BillableEntry, BillableOrder, type BillableShelf } from "#domain/Billables";

import { queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { billablesAsked } from "../../Viewed.ts";
import { Visit } from "../../Visit.ts";
import { planText } from "./BillableFields.ts";
import { BillablesActions } from "./ManyBillables.ts";

class ListBillables extends UiHttpApi.QueryService<ListBillables>()("staff/ListBillables", {
  ...queries,
  group: "staffBilling",
  endpoint: "billables",
}) {}
class SumBillables extends UiHttpApi.QueryService<SumBillables>()("staff/SumBillables", {
  ...queries,
  group: "staffBilling",
  endpoint: "billableSums",
}) {}

const nameOf = ({ description }: BillableEntry) => description;

export const Billables = Html.component({
  name: "Billables",
  props: Schema.Struct({ route: StaffRoute.subset(["Billables"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    billables: { query: ListBillables, args: ({ props: { route } }) => ({ query: billablesAsked(route.search) }) },
    sums: {
      query: SumBillables,
      args: ({ props: { route } }) => ({ query: Struct.omit(billablesAsked(route.search), ["before", "order"]) }),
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
      const { billing, sales, titles } = texts;
      const own = billing.billables;
      const { route } = h.props;
      const { edit, saving } = route.search;
      const { before, state, ...filter } = billablesAsked(route.search);
      const sums = AsyncResult.value(h.queries.sums);
      const addressed = { ...filter, state: state ?? ("any" as const) };

      const tab = (shelf: "any" | BillableShelf, label: string) => ({
        label,
        count: Option.getOrUndefined(
          Option.map(sums, ({ counts }) => format.number(counts[shelf === "any" ? "all" : shelf])),
        ),
        isCurrent: addressed.state === shelf,
        href: StaffRoute.Billables.href({ search: { ...Struct.omit(filter, ["invoicing"]), state: shelf } }),
      });
      const tabs = [
        tab("open", own.states.open),
        tab("held", own.states.held),
        tab("planned", own.states.planned),
        tab("over", own.states.over),
        tab("any", common.all),
      ];

      const ways = { NextInvoice: own.nextOn, On: own.onDay, Every: own.again };
      const invoicing = FilterChoice({
        label: own.plan,
        name: "invoicing",
        value: filter.invoicing,
        options: Array.map(Struct.keys(ways), (value) => ({ value, label: ways[value] })),
      });
      const parts = [
        FilterText({ label: own.search, name: "search", value: filter.search }),
        // What has no plan has none of these.
        ...(state === "held" || state === "over" ? [] : [invoicing]),
        FilterChoice({
          label: billing.money.notedBy,
          name: "recorder",
          value: filter.recorder,
          options: [
            { value: "system", label: vocabulary.actorKind.system },
            ...Array.map(Option.match(sums, { onNone: () => [], onSome: Struct.get("recorders") }), ({ id, name }) => ({
              value: id,
              label: name,
            })),
          ],
        }),
        ...(visit.site.currencies.length > 1
          ? [
              FilterChoice({
                label: billing.balances.currency,
                name: "currency",
                value: filter.currency,
                options: currencies(words, visit.site.currencies),
              }),
            ]
          : []),
      ];

      const sorting = BillableOrder.sorting(route.search);
      const quantityOf = ({ worth }: BillableEntry) =>
        worth._tag === "Hours" ? own.worked(format.count(worth.hours)) : format.number(1);
      const priceOf = ({ cost, worth }: BillableEntry) =>
        format.money({ amount: worth._tag === "Hours" ? worth.rate : worth.amount, currency: cost.currency });

      return Page(h, {
        props: { title: titles.Billables },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: {
                    label: titles.NewBillable,
                    look: "main",
                    needs: "billing.change",
                    href:
                      filter.customerId === undefined
                        ? StaffRoute.Billables.href({ search: { ...addressed, edit: "new" } })
                        : StaffRoute.NewBillable.href({ params: { id: filter.customerId } }),
                  },
                }),
              ],
            }),
            ForWhom(h, { props: { of: "NewBillable", isOpen: edit === "new" } }),
            SavedViews(h, {
              props: {
                label: sales.state,
                tabs,
                list: "Billables",
                asked: { _tag: "Billables", filter: { ...filter, ...(state === undefined ? {} : { state }) } },
                parts,
                saving,
              },
            }),
            Filter(
              h,
              ...parts,
              FilterOrder(sorting, {
                invoicing: own.plan,
                recorded: own.recorded,
                cost: document.amount,
              }),
            ),
            Selection(
              h,
              texts,
              [filter.customerId, filter.projectId, filter.ticketId],
              StaffRoute.Billables.href({ search: { state: "any" } }),
            ),
            Loaded(h, words, h.queries.billables, ({ entries, next }) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  {
                    rows: entries,
                    name: nameOf,
                    actions: (chosen) => [
                      Array.isReadonlyArrayNonEmpty(chosen) && BillablesActions(h, { props: { route, chosen } }),
                    ],
                  },
                  List(h, words, {
                    label: titles.Billables,
                    rows: entries,
                    name: nameOf,
                    href: ({ id }) => StaffRoute.Billable.href({ params: { id } }),
                    sorting,
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(Struct.omit(filter, ["order"])))
                      ? common.nothing
                      : common.notFound,
                    first: { name: document.description },
                    total: Option.match(sums, { onNone: () => [], onSome: Struct.get("costs") }),
                    columns: [
                      { name: titles.Customer, cell: (_row, { customer }) => customer.name },
                      { name: document.quantity, isNumber: true, cell: (_row, entry) => quantityOf(entry) },
                      {
                        name: document.unitPrice,
                        isNumber: true,
                        cell: (_row, entry) => priceOf(entry),
                        isSaid: ({ worth }) => worth._tag === "Fixed",
                      },
                      {
                        name: own.recorded,
                        by: "recorded",
                        cell: (_row, { admin, createdAt }) => {
                          const day = format.day(format.dayOf(createdAt));
                          return admin === null ? day : own.joined(day, admin);
                        },
                      },
                      {
                        name: own.plan,
                        by: "invoicing",
                        cell: (row, entry) => {
                          const text = planText({ texts, words }, entry);
                          return entry.plan === null
                            ? Status(row, "good", text)
                            : entry.plan._tag === "Held"
                              ? Status(row, "quiet", text)
                              : text;
                        },
                      },
                      {
                        name: document.amount,
                        by: "cost",
                        isNumber: true,
                        cell: (_row, { cost }) => format.money(cost),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, next ?? undefined, (more) =>
                  StaffRoute.Billables.href({ search: { ...addressed, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListBillables.layer, SumBillables.layer]));
