/** An affiliate: what they earn and have earned, the commissions to look at, and what was paid out. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Facts, Moment, Pager, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import type { StaffAffiliateView } from "#domain/Affiliates";
import { CommissionId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, InvoiceLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AffiliateForms } from "./AffiliateForms.ts";
import { PayoutsOf } from "./PayoutsOf.ts";

const from = { ...queries, group: "staffAffiliates" } as const;

class GetAffiliate extends UiHttpApi.QueryService<GetAffiliate>()("staff/GetAffiliate", {
  ...from,
  endpoint: "get",
}) {}
class ListCommissions extends UiHttpApi.QueryService<ListCommissions>()("staff/ListCommissions", {
  ...from,
  endpoint: "commissions",
}) {}
class ListPayouts extends UiHttpApi.QueryService<ListPayouts>()("staff/ListPayouts", {
  ...from,
  endpoint: "payouts",
}) {}
class ApproveCommission extends UiHttpApi.CommandService<ApproveCommission>()("staff/ApproveCommission", {
  ...commands,
  group: "staffAffiliates",
  endpoint: "approve",
}) {}
class ReverseCommission extends UiHttpApi.CommandService<ReverseCommission>()("staff/ReverseCommission", {
  ...commands,
  group: "staffAffiliates",
  endpoint: "reverse",
}) {}

const args = (id: CommissionId) => ({ params: { id } });
const ApproveButton = Action.make("ApproveButton", CommissionId, { command: ApproveCommission, args });
const ReverseButton = Action.make("ReverseButton", CommissionId, { command: ReverseCommission, args });

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { Affiliate: address } = Router.navigable(StaffRoute);

/** The address asks for a part of each list by the last entry of the part before. */
const before = <Id extends string>(id: Id | undefined) => (id === undefined ? {} : { before: id });

export const Affiliate = Html.component({
  name: "Affiliate",
  props: Schema.Struct({ route: StaffRoute.subset(["Affiliate"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    affiliate: { query: GetAffiliate, args: ({ props: { route } }) => ({ params: route.params }) },
    commissions: {
      query: ListCommissions,
      args: ({ props: { route } }) => ({ params: route.params, query: before(route.search.commissions) }),
    },
    payouts: {
      query: ListPayouts,
      args: ({ props: { route } }) => ({ params: route.params, query: before(route.search.payouts) }),
    },
  },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { common, document } = messages;
      const { billing, titles } = texts;
      const { affiliate: own, affiliates: labels } = billing;
      const { params, search } = h.props.route;
      const { form } = search;
      const [ownCurrency] = visit.site.currencies;

      const commissions = () =>
        Part(
          h,
          { title: own.commissions },
          Loaded(h, words, h.queries.commissions, (found) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: found.entries,
                key: ({ id }) => id,
                empty: { text: own.noCommissions, add: null },
                columns: [
                  { name: document.day, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                  {
                    name: titles.Service,
                    cell: ({ service }) =>
                      service === null
                        ? h.span.class("faint").children(words.messages.common.erased)
                        : ServiceLink(h, words, visit, service),
                  },
                  { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                  { name: titles.Invoice, cell: ({ invoice }) => InvoiceLink(h, words, visit, invoice) },
                  {
                    name: own.state,
                    cell: ({ maturesOn, reversed }) =>
                      reversed || maturesOn === null
                        ? Status(h, "quiet", own.reversed)
                        : maturesOn > today
                          ? Status(h, "warn", own.matures(format.day(maturesOn)))
                          : Status(h, "good", own.mature),
                  },
                  { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
                  {
                    name: null,
                    cell: ({ amount, id, maturesOn, reversed }) =>
                      h.div.class("row").children(
                        maturesOn !== null &&
                          (reversed || maturesOn > today) &&
                          ApproveButton(h, { key: id, props: { subject: id, label: own.approve, look: "text" } }),
                        maturesOn !== null &&
                          !reversed &&
                          ReverseButton(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: own.reverse,
                              look: "text",
                              doubt: {
                                question: own.reverseQuestion(format.money(amount)),
                                consequence: own.reverseConsequence,
                              },
                            },
                          }),
                      ),
                  },
                ],
              }),
              Pager(h, words, search.commissions, nextOf(found), (next) =>
                StaffRoute.Affiliate.href({
                  params,
                  search: next.before === undefined ? {} : { commissions: next.before },
                }),
              ),
            ),
          ),
        );

      const payouts = () =>
        Part(
          h,
          { title: own.payouts },
          Loaded(h, words, h.queries.payouts, (found) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: found.entries,
                key: ({ id }) => id,
                empty: { text: own.noPayouts, add: null },
                columns: [
                  { name: document.day, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                  { name: document.reference, cell: ({ reference }) => reference ?? own.asCredit },
                  { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
                ],
              }),
              Pager(h, words, search.payouts, nextOf(found), (next) =>
                StaffRoute.Affiliate.href({
                  params,
                  search: next.before === undefined ? {} : { payouts: next.before },
                }),
              ),
            ),
          ),
        );

      const details = (affiliate: StaffAffiliateView) => {
        const { commission, createdAt, maturing, paidOut, payable, recurring } = affiliate;
        return h.div.class("stack stack-l").children(
          Figures(h, [
            [labels.payable, format.money(payable)],
            [labels.maturing, format.money(maturing)],
            [labels.paidOut, format.money(paidOut)],
          ]),
          Beside(
            h,
            [
              Part(
                h,
                { title: texts.customers.terms.title },
                Facts(h, [
                  [
                    own.commission,
                    commission._tag === "Share"
                      ? format.rate(commission.rate)
                      : ownCurrency !== undefined && format.money({ amount: commission.amount, currency: ownCurrency }),
                  ],
                  [own.earnedBy, recurring ? own.ofAll : own.ofFirst],
                  [labels.visitors, format.number(affiliate.visitors)],
                  [labels.code, h.code(Copyable(h, { props: { text: affiliate.code } }))],
                  [own.since, Moment(h, words, createdAt)],
                ]),
              ),
            ],
            PayoutsOf(h, { props: { customerId: affiliate.customer.id, source: "commission" } }),
            commissions(),
            payouts(),
          ),
        );
      };

      const opening = (which: "edit" | "settle") =>
        StaffRoute.Affiliate.href({ params, search: { ...search, form: which } });

      return LoadedPage(h, words, h.queries.affiliate, (affiliate) => {
        const { customer, payable } = affiliate;
        const open = form === "settle" && payable.amount <= 0 ? undefined : form;
        return Page(h, {
          props: { title: customer.name },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                about: CustomerLink(h, words, visit, customer),
                actions: [
                  payable.amount > 0 &&
                    Opening(h, {
                      key: "settle",
                      props: { label: own.settle, icon: "payment", look: "main", href: opening("settle") },
                    }),
                  Opening(h, {
                    key: "edit",
                    props: { label: common.edit, icon: "edit", href: opening("edit") },
                  }),
                ],
              }),
              details(affiliate),
              Front(h, {
                props: {
                  name: "form",
                  title: open === undefined ? null : open === "edit" ? own.edit : own.settleTitle,
                },
                slots: {
                  form:
                    open === undefined
                      ? null
                      : AffiliateForms(h, {
                          key: open,
                          props: { affiliate, form: open },
                          onEmit: { Finished: () => Message.Finished() },
                        }),
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetAffiliate.layer,
      ListCommissions.layer,
      ListPayouts.layer,
      ApproveCommission.layer,
      ReverseCommission.layer,
    ]),
  );
