/** What a customer has left with the operator, how it came about, and the way to change it. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { CreditChange, CreditReason } from "#domain/Credit";
import { CustomerId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

class ListCredit extends UiHttpApi.QueryService<ListCredit>()("staff/ListCustomerCredit", {
  ...queries,
  group: "staffBilling",
  endpoint: "credit",
}) {}
class AdjustCredit extends UiHttpApi.CommandService<AdjustCredit>()("staff/AdjustCredit", {
  ...commands,
  group: "staffBilling",
  endpoint: "adjustCredit",
}) {}

const ChangeForm = Form.about("ChangeForm", CustomerId, {
  input: CreditChange,
  command: AdjustCredit,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

export const CustomerCredit = Html.component({
  name: "CustomerCredit",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerCredit"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    changes: {
      query: ListCredit,
      args: ({ props: { route } }) => ({ params: route.params, query: route.search }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { credit: own } = texts.customers;
      const { params, search } = h.props.route;
      return CustomerPage(h, h.reads, h.queries.customer, "CustomerCredit", ({ credit, id }) =>
        h.div.class("stack-l stack").children(
          h.div(h.p.class("figure").children(format.money(credit)), h.p.class("faint").children(own.intro)),
          visit.may("billing.change") &&
            h.section.class("card stack").children(
              h.h2(own.change),
              ChangeForm(h, {
                props: { subject: id, initial: { amount: noNumber, note: "" } },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.amount(fields.cell("amount"), credit.currency, { label: own.amount, hint: own.amountHint }),
                    fields.text(fields.cell("note"), { label: own.note, hint: own.noteHint }),
                    fields.submit(own.change),
                  );
                },
              }),
            ),
          Loaded(h, words, h.queries.changes, (changes) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: changes.entries,
                key: ({ id: entry }) => entry,
                columns: [
                  {
                    name: own.reason,
                    cell: ({ invoiceId, reason }) => {
                      const text = CreditReason.match(reason, messages.credit(format));
                      return invoiceId === null
                        ? text
                        : h.a.attr("href", StaffRoute.Invoice.href({ params: { id: invoiceId } })).children(text);
                    },
                  },
                  { name: own.by, cell: ({ admin }) => admin },
                  { name: own.date, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                  { name: own.amount, cell: ({ amount }) => format.money(amount), isNumber: true },
                ],
              }),
              Pager(h, words, search.before, nextOf(changes), (more) =>
                StaffRoute.CustomerCredit.href({ params, search: more }),
              ),
            ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, ListCredit.layer, AdjustCredit.layer]));
