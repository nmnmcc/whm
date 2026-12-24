/** The invoices of all customers, with what comes next for those that are unpaid. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterOrder, FilterSpan, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Status, Day, Pager } from "#components/Show";
import { Words } from "#components/Words";
import type { CustomerId } from "#domain/Ids";
import { InvoiceOrder, type InvoiceShelf, type StaffInvoiceEntry } from "#domain/Invoices";
import { InvoiceStatus } from "#domain/Vocabulary";
import { gatewayChoices } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Debtors } from "./Debtors.ts";
import { InvoiceState, wayText } from "./InvoiceState.ts";
import { InvoicesActions } from "./ManyInvoices.ts";

const Route = StaffRoute.subset(["Invoices"]);

class ListInvoices extends UiHttpApi.QueryService<ListInvoices>()("staff/ListInvoices", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoices",
}) {}
class SumInvoices extends UiHttpApi.QueryService<SumInvoices>()("staff/SumInvoices", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoiceSums",
}) {}

type Search = (typeof Route.Type)["search"];

/** Only what is overdue stands below its customers. */
const isGrouped = ({ group, status }: Pick<Search, "group" | "status">) => group !== undefined && status === "overdue";

/** From how many days on people ask what is late for long. */
const long = [7, 14, 30, 60, 90];

export const Invoices = Html.component({
  name: "Invoices",
  props: Schema.Struct({ route: Route }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    invoices: {
      query: ListInvoices,
      args: ({ props: { route } }) =>
        isGrouped(route.search) ? undefined : { query: Struct.omit(route.search, ["edit", "form", "group", "saving"]) },
    },
    sums: {
      query: SumInvoices,
      args: ({ props: { route } }) => ({
        query: Struct.omit(route.search, ["before", "edit", "form", "group", "order", "saving"]),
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
      const { billing, sales, titles } = texts;
      const own = billing.invoices;
      const { before, edit, form: _, saving, ...filter } = h.props.route.search;
      const mayChange = visit.may("billing.change");
      const sums = AsyncResult.value(h.queries.sums);
      /** Only what is unpaid has something ahead of it, and something to pay. */
      const areOwed = filter.status === "unpaid" || filter.status === "overdue" || filter.status === "held";

      /** What can be done with the invoices of one customer, which are chosen there. */
      const forCustomer = (id: CustomerId) =>
        h.div.class("row").children(
          Opening(h, {
            key: "merge",
            props: { label: titles.MergeInvoices, href: StaffRoute.MergeInvoices.href({ params: { id } }) },
          }),
          Opening(h, {
            key: "gather",
            props: { label: titles.GatherInvoices, href: StaffRoute.GatherInvoices.href({ params: { id } }) },
          }),
        );

      const shelf = (name: InvoiceShelf | undefined, label: string) => ({
        label,
        count: Option.getOrUndefined(Option.map(sums, ({ counts }) => format.number(counts[name ?? "all"]))),
        isCurrent: filter.status === name,
        href: StaffRoute.Invoices.href({
          search: {
            ...Struct.omit(filter, ["group", "lateBy", "status"]),
            ...(name === undefined ? {} : { status: name }),
            // Whoever is late is asked for all of it at once.
            ...(name === "overdue" ? { group: "customer" } : {}),
          },
        }),
      });

      const shelves = [
        shelf(undefined, common.all),
        shelf("unpaid", vocabulary.invoiceStatus.unpaid),
        shelf("overdue", billing.overdue),
        shelf("held", own.hold),
        shelf("draft", own.drafts),
      ];

      const parts = [
        FilterText({ label: own.search, name: "search", value: filter.search }),
        FilterSpan({
          label: document.invoicedOn,
          from: { name: "issuedFrom", value: filter.issuedFrom },
          until: { name: "issuedUntil", value: filter.issuedUntil },
        }),
        FilterChoice({
          label: document.method,
          name: "gateway",
          value: filter.gateway,
          options: gatewayChoices(words.naming),
        }),
        ...(visit.site.currencies.length > 1
          ? [
              FilterChoice({
                label: billing.balances.currency,
                name: "currency",
                value: filter.currency,
                options: Array.map(visit.site.currencies, ({ code }) => ({ value: code, label: code })),
              }),
            ]
          : []),
      ];
      const lateBy = FilterChoice({
        label: own.lateBy,
        name: "lateBy",
        value: filter.lateBy === undefined ? undefined : `${filter.lateBy}`,
        options: Array.map(long, (days) => ({ value: `${days}`, label: own.lateFor(format.count(days)) })),
      });
      // The tabs above the list are the same choice.
      const status = FilterChoice({
        label: sales.state,
        name: "status",
        value: filter.status,
        options: [
          { value: "overdue", label: billing.overdue },
          { value: "held", label: own.hold },
          ...Array.map(InvoiceStatus.literals, (value) => ({ value, label: vocabulary.invoiceStatus[value] })),
        ],
      });

      const sorting = InvoiceOrder.sorting(h.props.route.search);
      const nameOf = ({ number }: StaffInvoiceEntry) => number ?? own.draft;

      return Page(h, {
        props: { title: titles.Invoices },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: {
                    label: titles.NewInvoice,
                    look: "main",
                    needs: "billing.change",
                    href:
                      filter.customerId === undefined
                        ? StaffRoute.Invoices.href({ search: { ...filter, edit: "new" } })
                        : StaffRoute.NewInvoice.href({ params: { id: filter.customerId } }),
                  },
                }),
                LinkButton(h, {
                  label: billing.manyAsPdf,
                  href: StaffRoute.InvoicesFile.href({
                    search: {
                      ...(filter.issuedFrom === undefined ? {} : { from: filter.issuedFrom }),
                      ...(filter.issuedUntil === undefined ? {} : { until: filter.issuedUntil }),
                      ...(filter.gateway === undefined ? {} : { gateway: filter.gateway }),
                    },
                  }),
                }),
              ],
            }),
            ForWhom(h, { props: { of: "NewInvoice", isOpen: edit === "new" } }),
            filter.customerId !== undefined && mayChange && forCustomer(filter.customerId),
            // Whichever part is shown, the others say how many of what is looked for are in them.
            SavedViews(h, {
              props: {
                label: own.views,
                tabs: shelves,
                list: "Invoices",
                asked: { _tag: "Invoices", filter: Struct.omit(filter, ["group"]) },
                parts: [status, ...parts, lateBy],
                saving,
              },
            }),
            Filter(
              h,
              ...parts,
              filter.status === "overdue" && lateBy,
              filter.status === "overdue" &&
                FilterChoice({
                  label: own.group,
                  name: "group",
                  value: filter.group,
                  none: own.ungrouped,
                  options: [{ value: "customer", label: titles.Customer }],
                }),
              !isGrouped(filter) &&
                FilterOrder(sorting, {
                  number: titles.Invoice,
                  issuedOn: document.invoicedOn,
                  dueOn: document.dueOn,
                  total: document.total,
                  balance: document.balance,
                }),
            ),
            Selection(h, texts, [filter.customerId, filter.serviceId], StaffRoute.Invoices.href()),
            isGrouped(filter) &&
              Debtors(h, {
                props: { route: h.props.route, worth: Option.getOrNull(Option.map(sums, Struct.get("worth"))) },
              }),
            !isGrouped(filter) &&
              Loaded(h, words, h.queries.invoices, ({ entries, next }) =>
                h.div.class("stack").children(
                  Several(
                    h,
                    words,
                    {
                      rows: entries,
                      name: nameOf,
                      actions: (chosen) => [
                        Array.isReadonlyArrayNonEmpty(chosen) &&
                          InvoicesActions(h, { props: { route: h.props.route, chosen } }),
                      ],
                    },
                    List(h, words, {
                      label: titles.Invoices,
                      rows: entries,
                      name: nameOf,
                      href: ({ id }) => StaffRoute.Invoice.href({ params: { id } }),
                      sorting,
                      empty: Array.isReadonlyArrayEmpty(Struct.keys(Struct.omit(filter, ["order"])))
                        ? common.nothing
                        : common.notFound,
                      first: { name: titles.Invoice, by: "number" },
                      total: Option.match(sums, { onNone: () => [], onSome: Struct.get("owed") }),
                      about: (row, { isProforma }) => [
                        isProforma ? Status(row, "quiet", vocabulary.documentKind.proforma) : null,
                      ],
                      columns: [
                        { name: titles.Customer, cell: (_row, { customer }) => customer.name },
                        {
                          name: document.invoicedOn,
                          by: "issuedOn",
                          cell: (row, { issuedOn }) => Day(row, words, issuedOn),
                        },
                        {
                          name: document.dueOn,
                          by: "dueOn",
                          cell: (row, { dueOn }) => Day(row, words, dueOn),
                        },
                        {
                          name: sales.state,
                          cell: (row, entry) => InvoiceState(row, words, texts, entry),
                        },
                        areOwed && {
                          name: document.method,
                          cell: (_row, { way }) => way && wayText(words, texts, way),
                        },
                        areOwed && {
                          name: own.next,
                          cell: (row, { next: coming }) =>
                            coming &&
                            row.span.children(
                              Day(row, words, coming.on),
                              " ",
                              words.messages.vocabulary.pursuitStep[coming.step],
                            ),
                        },
                        !areOwed && {
                          name: document.total,
                          by: "total",
                          isNumber: true,
                          cell: (_row, { total }) => format.money(total),
                          isSaid: ({ balance, total }) => balance.amount === total.amount,
                        },
                        {
                          name: document.balance,
                          by: "balance",
                          isNumber: true,
                          cell: (_row, { balance }) => (balance.amount === 0 ? null : format.money(balance)),
                        },
                      ],
                    }),
                  ),
                  Pager(h, words, before, next ?? undefined, (more) =>
                    StaffRoute.Invoices.href({ search: { ...filter, ...more } }),
                  ),
                ),
              ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListInvoices.layer, SumInvoices.layer]));
