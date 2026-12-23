/** The affiliate programme: how to take part, the link to share, and what it has earned. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Facts, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import type { AffiliateView } from "#domain/Affiliates";
import { Charge } from "#domain/Charge";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const from = { ...queries, group: "affiliate" } as const;

class GetAffiliate extends UiHttpApi.QueryService<GetAffiliate>()("customer/GetAffiliate", {
  ...from,
  endpoint: "get",
}) {}
class ListCommissions extends UiHttpApi.QueryService<ListCommissions>()("customer/ListCommissions", {
  ...from,
  endpoint: "commissions",
}) {}
class ListPayouts extends UiHttpApi.QueryService<ListPayouts>()("customer/ListPayouts", {
  ...from,
  endpoint: "payouts",
}) {}
class JoinAffiliates extends UiHttpApi.CommandService<JoinAffiliates>()("customer/JoinAffiliates", {
  ...commands,
  group: "affiliate",
  endpoint: "join",
}) {}
class PayOut extends UiHttpApi.CommandService<PayOut>()("customer/PayOut", {
  ...commands,
  group: "affiliate",
  endpoint: "payOut",
}) {}

const JoinButton = Action.make("JoinButton", Schema.Null, { command: JoinAffiliates, args: () => ({}) });
const PayOutButton = Action.make("PayOutButton", Schema.Null, { command: PayOut, args: () => ({}) });

/** What was earned and what was paid out, each in parts of its own. */
const Earnings = Html.component({
  name: "Earnings",
  props: Schema.Struct({ route: CustomerRoute.subset(["Affiliate"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    commissions: {
      query: ListCommissions,
      args: ({ props: { route } }) => ({
        query: route.search.commissions === undefined ? {} : { before: route.search.commissions },
      }),
    },
    payouts: {
      query: ListPayouts,
      args: ({ props: { route } }) => ({
        query: route.search.payouts === undefined ? {} : { before: route.search.payouts },
      }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    const { format, today } = words;
    const { document } = words.messages;
    const { affiliate: own } = texts.billing;
    const { commissions: commissionsBefore, payouts: payoutsBefore } = h.props.route.search;
    return h.div.class("stack stack-l").children(
      h.section.class("stack").children(
        h.h2(own.commissions),
        Loaded(h, words, h.queries.commissions, (commissions) =>
          h.div.class("stack").children(
            Table(h, words, {
              rows: commissions.entries,
              key: ({ id }) => id,
              empty: { text: own.noCommissions, add: null },
              columns: [
                {
                  name: own.product,
                  cell: ({ product }) =>
                    product === null
                      ? h.span.class("faint").children(words.messages.common.erased)
                      : words.translate(product),
                },
                { name: document.day, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                {
                  name: own.state,
                  cell: ({ maturesOn, reversed }) =>
                    reversed || maturesOn === null
                      ? Badge(h, "quiet", own.reversed)
                      : maturesOn > today
                        ? Badge(h, "warn", own.openUntil(format.day(maturesOn)))
                        : Badge(h, "good", own.confirmed),
                },
                { name: document.amount, cell: ({ amount }) => format.money(amount), isNumber: true },
              ],
            }),
            Pager(h, words, commissionsBefore, nextOf(commissions), ({ before }) =>
              CustomerRoute.Affiliate.href({
                search: {
                  ...(before === undefined ? {} : { commissions: before }),
                  ...(payoutsBefore === undefined ? {} : { payouts: payoutsBefore }),
                },
              }),
            ),
          ),
        ),
      ),
      h.section.class("stack").children(
        h.h2(own.payouts),
        Loaded(h, words, h.queries.payouts, (payouts) =>
          h.div.class("stack").children(
            Table(h, words, {
              rows: payouts.entries,
              key: ({ id }) => id,
              empty: { text: own.noPayouts, add: null },
              columns: [
                { name: document.day, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                { name: document.reference, cell: ({ reference }) => reference ?? own.asCredit },
                { name: document.amount, cell: ({ amount }) => format.money(amount), isNumber: true },
              ],
            }),
            Pager(h, words, payoutsBefore, nextOf(payouts), ({ before }) =>
              CustomerRoute.Affiliate.href({
                search: {
                  ...(commissionsBefore === undefined ? {} : { commissions: commissionsBefore }),
                  ...(before === undefined ? {} : { payouts: before }),
                },
              }),
            ),
          ),
        ),
      ),
    );
  },
});

export const Affiliate = Html.component({
  name: "Affiliate",
  props: Schema.Struct({ route: CustomerRoute.subset(["Affiliate"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { affiliate: { query: GetAffiliate, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { affiliate: own } = texts.billing;

      const terms = ({ commission, minimum: { currency }, recurring }: AffiliateView) =>
        Charge.match(commission, {
          Share: ({ rate }) => (recurring ? own.eachTime : own.firstOnly)(format.rate(rate)),
          Fixed: ({ amount }) => (recurring ? own.fixedEachTime : own.fixedOnce)(format.money({ amount, currency })),
        });
      /** Staff who act for the customer need not wait for the minimum. */
      const canPayOut = ({ minimum, payable }: AffiliateView) =>
        payable.amount > 0 && (payable.amount >= minimum.amount || visit.session?.as._tag === "Staff");

      return Page(h, {
        props: { title: texts.titles.Affiliate },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.affiliate, (affiliate) =>
              affiliate === null
                ? visit.site.affiliates
                  ? h.div
                      .class("stack")
                      .children(
                        h.p(own.invitation),
                        JoinButton(h, { props: { subject: null, label: own.join, look: "primary" } }),
                      )
                  : h.p(own.closed)
                : h.div.class("stack stack-l").children(
                    h.section
                      .class("card stack")
                      .children(
                        h.h2(own.link),
                        Copyable(h, { props: { text: affiliate.link.href } }),
                        h.p(own.linkHint),
                        h.p(terms(affiliate)),
                      ),
                    h.section.class("stack").children(
                      Facts(h, [
                        [own.payable, h.strong(format.money(affiliate.payable))],
                        [own.maturing, format.money(affiliate.maturing)],
                        [own.paidOut, format.money(affiliate.paidOut)],
                        [own.visitors, format.number(affiliate.visitors)],
                      ]),
                      canPayOut(affiliate)
                        ? PayOutButton(h, {
                            props: { subject: null, label: own.payOut, look: "primary" },
                          })
                        : h.p.class("faint").children(own.payOutHint(format.money(affiliate.minimum))),
                    ),
                    Earnings(h, { props: { route: h.props.route } }),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetAffiliate.layer,
      ListCommissions.layer,
      ListPayouts.layer,
      JoinAffiliates.layer,
      PayOut.layer,
    ]),
  );
