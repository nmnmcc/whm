/** What a customer has left with the operator, how it came about, and the way to change it. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { CreditReason } from "#domain/Credit";

import { queries } from "../../Client.ts";
import { changerOf } from "../../Crediting.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { PayoutsOf } from "../billing/PayoutsOf.ts";
import { CreditForm } from "./CreditForm.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

class ListCredit extends UiHttpApi.QueryService<ListCredit>()("staff/ListCustomerCredit", {
  ...queries,
  group: "staffBilling",
  endpoint: "credit",
}) {}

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
      args: ({
        props: {
          route: { params, search },
        },
      }) => ({ params, query: search.before === undefined ? {} : { before: search.before } }),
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
      return CustomerPage(h, h.reads, h.queries.customer, "CustomerCredit", ({ id, money, name }) => {
        const isOpen = search.form !== undefined && visit.may("billing.change");
        return h.div.class("stack-l stack").children(
          h.div.class("row-apart").children(
            money !== undefined && h.p.class("figure").children(format.money(money.credit)),
            Opening(h, {
              props: {
                label: own.change,
                look: "main",
                needs: "billing.change",
                href: StaffRoute.CustomerCredit.href({ params, search: { ...search, form: "credit" } }),
              },
            }),
          ),
          Front(h, {
            props: { title: isOpen ? own.change : null, name: "form" },
            slots: {
              form:
                isOpen && money !== undefined
                  ? CreditForm(h, {
                      props: {
                        id,
                        credit: money.credit,
                        unpaid: money.unpaid,
                        back: StaffRoute.CustomerCredit.href({ params }),
                      },
                    })
                  : null,
            },
          }),
          PayoutsOf(h, { props: { customerId: id, source: "credit" } }),
          Loaded(h, words, h.queries.changes, (changes) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: changes.entries,
                key: ({ id: entry }) => entry,
                empty: { add: null },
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
                  { name: own.by, cell: (change) => changerOf(words, change, name) },
                  { name: own.date, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                  { name: own.amount, cell: ({ amount }) => format.money(amount), isNumber: true },
                ],
              }),
              Pager(h, words, search.before, nextOf(changes), (more) =>
                StaffRoute.CustomerCredit.href({ params, search: more }),
              ),
            ),
          ),
        );
      });
    },
  })
  .pipe(Component.provide([GetCustomer.layer, ListCredit.layer]));
