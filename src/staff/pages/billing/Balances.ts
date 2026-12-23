/** What the payment providers hold for the operator, as they told it lately. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Empty, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { ProviderBalances } from "#domain/Balances";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "staffBilling";

export class ListBalances extends UiHttpApi.QueryService<ListBalances>()("staff/ListBalances", {
  ...queries,
  group,
  endpoint: "balances",
}) {}
class RefreshBalances extends UiHttpApi.CommandService<RefreshBalances>()("staff/RefreshBalances", {
  ...commands,
  group,
  endpoint: "refreshBalances",
}) {}

const RefreshButton = Action.make("RefreshBalancesButton", Schema.Null, { command: RefreshBalances, args: () => ({}) });

export const Balances = Html.component({
  name: "Balances",
  props: Schema.Struct({ route: StaffRoute.subset(["Balances"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { balances: { query: ListBalances, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const own = texts.billing.balances;

      const provider = (told: ProviderBalances) =>
        Part(
          h,
          {
            title: moduleName(told.gateway, words.naming),
            more: h.p(own.asOf, " ", Moment(h, words, told.askedAt)),
          },
          told._tag === "Untold"
            ? h.p(own.untold(told.problem))
            : Table(h, words, {
                rows: told.balances,
                key: ({ total }) => total.currency.code,
                empty: { text: own.nothing, add: null },
                columns: [
                  { name: own.currency, cell: ({ total }) => format.currency(total.currency.code) },
                  {
                    name: own.available,
                    isNumber: true,
                    cell: ({ available }) => (available === null ? own.notTold : format.money(available)),
                  },
                  { name: own.total, isNumber: true, cell: ({ total }) => format.money(total) },
                ],
              }),
        );

      return Page(h, {
        props: { title: texts.titles.Balances },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: own.intro,
              actions: [RefreshButton(h, { props: { subject: null, label: own.refresh } })],
            }),
            Loaded(h, words, h.queries.balances, (all) =>
              Array.isReadonlyArrayNonEmpty(all)
                ? h.div.class("stack stack-l").children(...Array.map(all, provider))
                : Empty(h, { icon: "account_balance", text: own.none }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListBalances.layer, RefreshBalances.layer]));
