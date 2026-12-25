/** What the payment providers hold for the operator, as they told it lately, and what keeps some of it there. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Day, Empty, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { Balance, ProviderBalances, ProvidersHoldings } from "#domain/Balances";
import type { Money } from "#domain/Money";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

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

type Movement = ProvidersHoldings["movements"][number];

export const Balances = Html.component({
  name: "Balances",
  props: Schema.Struct({ route: StaffRoute.subset(["Balances"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { balances: { query: ListBalances, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, naming } = words;
      const own = texts.billing.balances;
      const nameOf = ({ gateway }: { readonly gateway: ProviderBalances["gateway"] }) => moduleName(gateway, naming);
      const money = (sum: Money | null) => sum && format.money(sum);

      const failure = ({ gateway, problem }: ProviderBalances) =>
        problem === null
          ? []
          : [
              h.div
                .key(gateway)
                .class("notice notice-bad")
                .children(
                  Icon(h, "warning"),
                  h.span(own.untold(nameOf({ gateway }), problem)),
                  visit.sees("Ways") &&
                    h.a
                      .attr("href", StaffRoute.Ways.href({ search: { edit: gateway } }))
                      .children(texts.titles.Settings),
                ),
            ];

      const payoutOf = ({ payout }: Balance) =>
        payout && (payout._tag === "ByHand" ? own.manual : Day(h, words, payout.day));

      const provider = ({ gateway, told }: ProviderBalances) =>
        told === null
          ? []
          : [
              Part(
                h,
                { title: nameOf({ gateway }), more: h.span.class("faint small").children(Moment(h, words, told.at)) },
                Table(h, words, {
                  rows: told.balances,
                  key: ({ total }) => total.currency.code,
                  empty: { text: own.nothing, add: null },
                  columns: [
                    { name: own.currency, cell: ({ total }) => format.currency(total.currency.code) },
                    { name: own.available, isNumber: true, cell: ({ available }) => money(available) },
                    { name: own.inTransit, isNumber: true, cell: ({ inTransit }) => money(inTransit) },
                    { name: own.held, isNumber: true, cell: ({ held }) => money(held) },
                    { name: own.total, isBeside: true, isNumber: true, cell: ({ total }) => money(total) },
                    { name: own.payout, isNumber: true, cell: payoutOf },
                  ],
                }),
              ).key(gateway),
            ];

      const sourceOf = ({ reference, source }: Movement) => {
        if (source === null) return reference;
        const { name } = source.customer;
        return source._tag === "Payment"
          ? h.a.attr("href", StaffRoute.Transaction.href({ params: { id: source.id } })).children(own.payment(name))
          : h.a.attr("href", StaffRoute.Dispute.href({ params: { id: source.id } })).children(own.dispute(name));
      };

      return Page(h, {
        props: { title: texts.titles.Balances },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [RefreshButton(h, { props: { subject: null, label: own.refresh, icon: "renew" } })],
            }),
            Loaded(h, words, h.queries.balances, ({ movements, providers }) =>
              Array.isReadonlyArrayNonEmpty(providers)
                ? h.div.class("stack stack-l").children(
                    ...Array.flatMap(providers, failure),
                    ...Array.flatMap(providers, provider),
                    Array.isReadonlyArrayNonEmpty(movements) &&
                      Part(
                        h,
                        { title: own.moves },
                        Table(h, words, {
                          rows: movements,
                          key: ({ gateway, reference }) => `${gateway} ${reference}`,
                          empty: { add: null },
                          columns: [
                            { name: own.provider, cell: nameOf },
                            { name: own.kind, cell: ({ kind }) => own[kind] },
                            { name: own.source, isName: true, cell: sourceOf },
                            { name: texts.customers.credit.date, cell: ({ day }) => Day(h, words, day) },
                            { name: own.gross, isNumber: true, cell: ({ gross }) => money(gross) },
                            {
                              name: texts.billing.fee,
                              isNumber: true,
                              cell: ({ fee }) => money({ ...fee, amount: Amount.negate(fee.amount) }),
                            },
                            { name: own.net, isNumber: true, cell: ({ net }) => money(net) },
                          ],
                        }),
                      ),
                  )
                : Empty(h, { text: own.none }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListBalances.layer, RefreshBalances.layer]));
