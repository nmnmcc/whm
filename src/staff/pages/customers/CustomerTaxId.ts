/** What tax authorities have said about the number of a customer, as evidence, and the way to ask again. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";
import { TaxIdBadge } from "./TaxIdBadge.ts";

class ListChecks extends UiHttpApi.QueryService<ListChecks>()("staff/ListTaxIdChecks", {
  ...queries,
  group: "customers",
  endpoint: "taxIdChecks",
}) {}
class CheckTaxId extends UiHttpApi.CommandService<CheckTaxId>()("staff/CheckTaxId", {
  ...commands,
  group: "customers",
  endpoint: "checkTaxId",
}) {}

const CheckButton = Action.make("CheckButton", CustomerId, {
  command: CheckTaxId,
  args: (id) => ({ params: { id } }),
});

export const CustomerTaxId = Html.component({
  name: "CustomerTaxId",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerTaxId"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    checks: {
      query: ListChecks,
      args: ({ props: { route } }) => ({ params: route.params, query: route.search }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { customers, titles } = texts;
      const { taxIds: own } = customers;
      const { params, search } = h.props.route;
      return CustomerPage(h, h.reads, h.queries.customer, "CustomerTaxId", ({ id, taxId, taxIdState }) =>
        h.div.class("stack-l stack").children(
          h.div
            .class("stack")
            .children(
              taxId !== "" && h.p.class("figure").children(taxId),
              taxIdState === null
                ? h.p(own.none)
                : h.div
                    .class("row")
                    .children(
                      TaxIdBadge(h, texts, taxIdState),
                      CheckButton(h, { props: { subject: id, label: own.ask, success: own.asked } }),
                    ),
            ),
          h.p.class("faint").children(own.intro),
          Loaded(h, words, h.queries.checks, (checks) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: checks.entries,
                key: ({ id: entry }) => entry,
                empty: { add: null },
                columns: [
                  { name: titles.CustomerTaxId, cell: ({ number }) => number },
                  {
                    name: texts.setup.state,
                    cell: ({ isValid }) => TaxIdBadge(h, texts, isValid ? "confirmed" : "unknown"),
                  },
                  {
                    name: own.registered,
                    cell: ({ address, name }) =>
                      h.div(h.div(name), h.div.class("faint small written").children(address)),
                  },
                  { name: own.reference, cell: ({ reference }) => reference },
                  { name: own.authority, cell: ({ authority }) => moduleName(authority, words.naming) },
                  { name: own.checkedAt, cell: ({ checkedAt }) => Moment(h, words, checkedAt) },
                ],
              }),
              Pager(h, words, search.before, nextOf(checks), (more) =>
                StaffRoute.CustomerTaxId.href({ params, search: more }),
              ),
            ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, ListChecks.layer, CheckTaxId.layer]));
