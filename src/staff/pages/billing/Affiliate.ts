/** An affiliate: what they earn and have earned, the commissions to look at, and what was paid out. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Badge, Facts, Moment, Pager } from "#components/Show";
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
        h.section.class("stack").children(
          h.h2(own.commissions),
          Loaded(h, words, h.queries.commissions, (found) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: found.entries,
                key: ({ id }) => id,
                empty: own.noCommissions,
                columns: [
                  { name: document.day, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                  { name: titles.Service, cell: ({ service }) => ServiceLink(h, words, visit, service) },
                  { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, visit, customer) },
                  { name: titles.Invoice, cell: ({ invoice }) => InvoiceLink(h, words, visit, invoice) },
                  {
                    name: own.state,
                    cell: ({ maturesOn, reversed }) =>
                      reversed
                        ? Badge(h, "quiet", own.reversed)
                        : maturesOn > today
                          ? Badge(h, "warn", own.matures(format.day(maturesOn)))
                          : Badge(h, "good", own.mature),
                  },
                  { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
                  {
                    name: null,
                    cell: ({ amount, id, maturesOn, reversed }) =>
                      h.div.class("row").children(
                        (reversed || maturesOn > today) &&
                          ApproveButton(h, { key: id, props: { subject: id, label: own.approve, look: "plain" } }),
                        !reversed &&
                          ReverseButton(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: own.reverse,
                              look: "plain",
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
        h.section.class("stack").children(
          h.h2(own.payouts),
          Loaded(h, words, h.queries.payouts, (found) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: found.entries,
                key: ({ id }) => id,
                empty: own.noPayouts,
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
        const { commission, createdAt, customer, id, maturing, paidOut, payable, recurring } = affiliate;
        const opening = (which: "edit" | "settle", label: string, look: "primary" | "usual") =>
          Opening(h, {
            key: which,
            props: { label, look, href: StaffRoute.Affiliate.href({ params: { id }, search: { form: which } }) },
          });
        return [
          h.section.class("stack").children(
            Facts(h, [
              [titles.Customer, CustomerLink(h, visit, customer)],
              [labels.payable, h.strong(format.money(payable))],
              [labels.maturing, format.money(maturing)],
              [labels.paidOut, format.money(paidOut)],
              [
                own.commission,
                commission._tag === "Share"
                  ? format.rate(commission.rate)
                  : ownCurrency !== undefined && format.money({ amount: commission.amount, currency: ownCurrency }),
              ],
              [own.earnedBy, recurring ? own.ofAll : own.ofFirst],
              [labels.visitors, format.number(affiliate.visitors)],
              [labels.code, h.code(affiliate.code)],
              [own.since, Moment(h, words, createdAt)],
            ]),
            h.div
              .class("row")
              .children(
                payable.amount > 0 && opening("settle", own.settle, "primary"),
                opening("edit", common.edit, "usual"),
              ),
          ),
          commissions(),
          payouts(),
        ];
      };

      return LoadedPage(h, words, h.queries.affiliate, (affiliate) =>
        Page(h, {
          props: { title: affiliate.customer.name },
          view: (page) =>
            h.article.class("stack stack-l").children(
              page.title(h.h1),
              ...(form === undefined || (form === "settle" && affiliate.payable.amount <= 0)
                ? details(affiliate)
                : [
                    AffiliateForms(h, {
                      key: form,
                      props: { affiliate, form },
                      onEmit: { Finished: () => Message.Finished() },
                    }),
                  ]),
            ),
        }),
      );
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
