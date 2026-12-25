/** An affiliate: what they earn and have earned, whom they brought, the commissions to look at, and what was paid out. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts, Pager, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import type { StaffAffiliateView } from "#domain/Affiliates";
import { CommissionId } from "#domain/Ids";
import { Refusals } from "#domain/Several";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, InvoiceNumber, ServiceLink, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AffiliateTermsForm } from "./AffiliateForms.ts";
import { CommissionPayouts } from "./CommissionPayouts.ts";
import { commissionText, refusalsOf } from "./CommissionTexts.ts";
import { PayoutsOf } from "./PayoutsOf.ts";

const from = { ...queries, group: "staffAffiliates" } as const;

class GetAffiliate extends UiHttpApi.QueryService<GetAffiliate>()("staff/GetAffiliate", {
  ...from,
  endpoint: "get",
}) {}
class ListBrought extends UiHttpApi.QueryService<ListBrought>()("staff/ListBrought", {
  ...from,
  endpoint: "brought",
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
const CommissionMenu = More.make("CommissionMenu", CommissionId, {
  approve: More.doing({ command: ApproveCommission, args }),
  reverse: More.doing({ command: ReverseCommission, args }),
});

const Refused = { refused: Refusals(Schema.String) };
const Message = UiSchema.TaggedEnum({ Finished: {}, Paid: Refused });

const { Affiliate: address } = Router.navigable(StaffRoute);

/** The address asks for a part of each list by the last entry of the part before. */
const before = <Id extends string>(id: Id | undefined) => (id === undefined ? {} : { before: id });

export const Affiliate = Html.component({
  name: "Affiliate",
  props: Schema.Struct({ route: StaffRoute.subset(["Affiliate"]) }),
  model: Schema.Struct(Refused),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    affiliate: { query: GetAffiliate, args: ({ props: { route } }) => ({ params: route.params }) },
    brought: {
      query: ListBrought,
      args: ({ props: { route } }) => ({ params: route.params, query: before(route.search.brought) }),
    },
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
    init: () => ({ refused: [] }),
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Paid: ($, { refused }) =>
        $.set({ refused }).run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h, { refused }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { common, document } = messages;
      const { billing, titles } = texts;
      const { affiliate: own, affiliates: labels } = billing;
      const { params, search } = h.props.route;
      const { form } = search;

      const brought = () =>
        Part(
          h,
          { title: own.brought },
          Loaded(h, words, h.queries.brought, (found) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: found.entries,
                key: ({ id }) => id,
                empty: { text: own.noBrought, add: null },
                columns: [
                  {
                    name: titles.Customer,
                    cell: ({ bought }) =>
                      bought === null
                        ? h.span.class("faint").children(common.erased)
                        : CustomerLink(h, words, visit, bought.customer),
                  },
                  {
                    name: titles.Service,
                    cell: ({ bought }) => bought && ServiceLink(h, words, visit, bought.service),
                  },
                  { name: own.since, cell: ({ createdAt }) => Day(h, words, format.dayOf(createdAt)) },
                  { name: own.payments, isNumber: true, cell: ({ payments }) => format.number(payments) },
                  { name: own.commission, isNumber: true, cell: ({ commission }) => format.money(commission) },
                ],
              }),
              Pager(h, words, search.brought, nextOf(found), (next) =>
                StaffRoute.Affiliate.href({
                  params,
                  search: next.before === undefined ? {} : { brought: next.before },
                }),
              ),
            ),
          ),
        );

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
                  { name: document.day, cell: ({ createdAt }) => Day(h, words, format.dayOf(createdAt)) },
                  {
                    name: titles.Customer,
                    cell: ({ customer, service }) =>
                      h.div(
                        CustomerLink(h, words, visit, customer),
                        service !== null && h.div.class("faint small").children(serviceTitle(words, texts, service)),
                      ),
                  },
                  {
                    name: own.state,
                    cell: ({ maturesOn, reversed }) =>
                      reversed || maturesOn === null
                        ? Status(h, "quiet", own.reversed)
                        : maturesOn > today
                          ? h.div(
                              Status(h, "warn", labels.maturing),
                              h.div.class("faint small").children(own.matures(format.day(maturesOn))),
                            )
                          : Status(h, "good", own.mature),
                  },
                  {
                    name: document.paid,
                    isNumber: true,
                    cell: ({ invoice, paid }) =>
                      h.div(format.money(paid), h.div.class("small").children(InvoiceNumber(h, words, visit, invoice))),
                  },
                  { name: own.commission, isNumber: true, cell: ({ amount }) => format.money(amount) },
                  {
                    name: null,
                    cell: ({ amount, customer, id, maturesOn, reversed }) =>
                      CommissionMenu(h, {
                        key: id,
                        props: {
                          subject: id,
                          label: customer.name,
                          entries: [
                            maturesOn !== null &&
                              (reversed || maturesOn > today) && { name: "approve", label: own.approve, icon: "check" },
                            maturesOn !== null &&
                              !reversed && {
                                name: "reverse",
                                label: own.reverse,
                                icon: "undo",
                                isBad: true,
                                doubt: {
                                  question: own.reverseQuestion(format.money(amount)),
                                  consequence: own.reverseConsequence,
                                },
                              },
                          ],
                        },
                      }),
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
                  { name: document.day, cell: ({ paidOn }) => Day(h, words, paidOn) },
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

      /** What was paid last, what can be paid now, and what follows. */
      const course = ({ ahead, payable }: StaffAffiliateView) => {
        const last = Option.flatMap(AsyncResult.value(h.queries.payouts), ({ entries }) => Array.head(entries));
        return (
          (Option.isSome(last) || payable.amount > 0 || Array.isReadonlyArrayNonEmpty(ahead)) &&
          Part(
            h,
            { title: own.course },
            Timeline(h, words, own.canPay(format.money(payable)), [
              ...Option.match(last, {
                onNone: () => [],
                onSome: ({ amount, paidOn }) => [[own.wasPaid(format.money(amount)), paidOn] as const],
              }),
              ...Array.map(ahead, ({ amount, on }) => [own.canPay(format.money(amount)), on] as const),
            ]),
          )
        );
      };

      const opening = (which: "edit" | "pay") =>
        StaffRoute.Affiliate.href({ params, search: { ...search, form: which } });
      const back = StaffRoute.Affiliate.href({ params });

      return LoadedPage(h, words, h.queries.affiliate, (affiliate) => {
        const { account, code, commission, createdAt, customer, link, maturing, paidOut, payable, recurring } =
          affiliate;
        const open = form === "pay" && payable.amount <= 0 ? undefined : form;
        return Page(h, {
          props: { title: customer.name },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  about: CustomerLink(h, words, visit, customer),
                  actions: [
                    payable.amount > 0 &&
                      Opening(h, {
                        key: "pay",
                        props: {
                          label: labels.pay(format.money(payable)),
                          icon: "payment",
                          look: "main",
                          href: opening("pay"),
                        },
                      }),
                    Opening(h, {
                      key: "edit",
                      props: { label: common.edit, icon: "edit", href: opening("edit") },
                    }),
                  ],
                  notices: [refusalsOf(h, words, refused, () => null)],
                  figures: Figures(h, [
                    [labels.payable, format.money(payable)],
                    [labels.maturing, format.money(maturing)],
                    [labels.paidOut, format.money(paidOut)],
                    [labels.way, account === null ? labels.credit : `${labels.bank} · ${account.ending}`],
                    [labels.customers, format.number(affiliate.customers)],
                    [labels.visitors, format.number(affiliate.visitors)],
                  ]),
                  timeline: course(affiliate),
                  aside: [
                    Part(
                      h,
                      { title: own.terms },
                      Facts(h, [
                        [own.commission, commissionText(words, visit.site.currencies, commission)],
                        [own.earnedBy, recurring ? own.ofAll : own.ofFirst],
                        [own.since, Day(h, words, format.dayOf(createdAt))],
                      ]),
                    ),
                    Part(
                      h,
                      { title: own.link },
                      Facts(h, [
                        [labels.code, h.code(Copyable(h, { key: "code", props: { text: code } }))],
                        [own.link, Copyable(h, { key: "link", props: { text: link.href } })],
                      ]),
                    ),
                    payouts(),
                  ],
                },
                PayoutsOf(h, { props: { customerId: customer.id, source: "commission" } }),
                brought(),
                commissions(),
              ),
              Front(h, {
                props: {
                  name: "form",
                  title: open === undefined ? null : open === "edit" ? own.edit : own.settle,
                },
                slots: {
                  form:
                    open === undefined
                      ? null
                      : open === "edit"
                        ? AffiliateTermsForm(h, {
                            key: "edit",
                            props: { affiliate },
                            onEmit: { Finished: () => Message.Finished() },
                          })
                        : CommissionPayouts(h, {
                            key: "pay",
                            props: { affiliates: [affiliate], back },
                            onEmit: { Sent: Message.Paid },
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
      ListBrought.layer,
      ListCommissions.layer,
      ListPayouts.layer,
      ApproveCommission.layer,
      ReverseCommission.layer,
    ]),
  );
