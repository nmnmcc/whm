/** What is overdue, below the customers who are to pay it. Who is chosen is chosen with all that is shown of them. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Several } from "#components/Several";
import { Day, Pager, Status } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { daysUntil } from "#domain/CalendarDate";
import { type Debtor, DebtorOrder } from "#domain/Debtors";
import type { InvoiceContent } from "#domain/InvoiceContents";
import { Money } from "#domain/Money";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { InvoiceState, wayText } from "./InvoiceState.ts";
import { InvoicesActions } from "./ManyInvoices.ts";

export class ListDebtors extends UiHttpApi.QueryService<ListDebtors>()("staff/ListDebtors", {
  ...queries,
  group: "staffBilling",
  endpoint: "debtors",
}) {}

const Route = StaffRoute.subset(["Invoices"]);
const isOrder = Schema.is(Schema.toType(DebtorOrder.fields.order));
const isPlace = Schema.is(Schema.toType(DebtorOrder.fields.before));

/** The order in the address, if customers can be put in that as well as invoices. */
const orderIn = ({ before, order }: (typeof Route.Type)["search"]) => ({
  ...(isOrder(order) && order !== undefined ? { order } : {}),
  ...(isPlace(before) && before !== undefined ? { before } : {}),
});

/** So many things that an invoice is for are named. */
const mostNamed = 3;

export const contentsText = ({ format, translate }: Wording, contents: ReadonlyArray<InvoiceContent>): string => {
  const names = Array.map(contents, (content) => {
    if (content._tag === "Service") return translate(content.name);
    return content._tag === "Domain" ? content.name : content.description;
  });
  return format.list([...Array.take(names, mostNamed), ...(names.length > mostNamed ? ["…"] : [])]);
};

/** What staff have to know of a customer before they write to them. */
const factsOf = (words: Wording, texts: StaffTexts, { count, email, way }: Debtor): ReadonlyArray<string> => [
  texts.billing.invoices.count(words.format.count(count)),
  email,
  way === null ? texts.billing.invoices.noWay : wayText(words, texts, way),
];

export const Debtors = Html.component({
  name: "Debtors",
  props: Schema.Struct({
    route: Route,
    /** What all of it is worth in the currency of the operator, once that is known. */
    worth: Schema.NullOr(Money),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    debtors: {
      query: ListDebtors,
      args: ({ props: { route } }) => ({
        query: {
          ...Struct.omit(route.search, ["before", "edit", "form", "group", "order", "status"]),
          ...orderIn(route.search),
        },
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { route, worth } = h.props;
      const { format, messages } = words;
      const { common, document } = messages;
      const own = texts.billing.invoices;
      const { edit: _, form: __, ...search } = route.search;
      const nameOf = ({ number }: Debtor["invoices"][number]) => number ?? own.draft;
      return Loaded(h, words, h.queries.debtors, ({ entries, next }) => {
        const rows = Array.flatMap(entries, (debtor) =>
          Array.map(debtor.invoices, (invoice) => ({ ...invoice, debtor })),
        );
        return h.div.class("stack").children(
          Several(
            h,
            words,
            {
              rows,
              name: nameOf,
              actions: (chosen) => [
                Array.isReadonlyArrayNonEmpty(chosen) && InvoicesActions(h, { props: { route, chosen } }),
              ],
            },
            List(h, words, {
              label: texts.titles.Invoices,
              rows,
              name: nameOf,
              href: ({ id }) => StaffRoute.Invoice.href({ params: { id } }),
              sorting: DebtorOrder.sorting(orderIn(route.search)),
              empty: common.nothing,
              first: { name: texts.titles.Invoice },
              group: ({ debtor }) => ({
                id: debtor.customer.id,
                name: debtor.customer.name,
                href: StaffRoute.Invoices.href({ search: { customerId: debtor.customer.id, status: "overdue" } }),
                facts: factsOf(words, texts, debtor),
                sum: format.money(debtor.owed),
              }),
              total: worth === null ? [] : [worth],
              totalName: own.worth,
              columns: [
                { name: own.contents, cell: (_row, { contents }) => contentsText(words, contents) },
                { name: document.dueOn, by: "dueOn", cell: (row, { dueOn }) => Day(row, words, dueOn) },
                {
                  name: own.overdueFor,
                  cell: (row, entry) =>
                    entry.hold === null
                      ? Status(row, "bad", own.days(format.count(daysUntil(entry.dueOn, words.today))))
                      : InvoiceState(row, words, texts, entry),
                },
                {
                  name: own.last,
                  cell: (row, { last }) =>
                    last && row.span.children(Day(row, words, last.on), " ", own.sent[last.what]),
                },
                {
                  name: own.next,
                  cell: (row, { next: coming }) =>
                    coming &&
                    row.span.children(
                      Day(row, words, coming.on),
                      " ",
                      words.messages.vocabulary.pursuitStep[coming.step],
                    ),
                },
                {
                  name: document.balance,
                  by: "balance",
                  isNumber: true,
                  cell: (_row, { balance }) => format.money(balance),
                },
              ],
            }),
          ),
          Pager(h, words, orderIn(route.search).before, next ?? undefined, (more) =>
            StaffRoute.Invoices.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
          ),
        );
      });
    },
  })
  .pipe(Component.provide([ListDebtors.layer]));
