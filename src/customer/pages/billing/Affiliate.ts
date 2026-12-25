/** The affiliate programme: what it earns and how to take part, or the link to share and what it has brought. */
import { Array, Equal, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton, LinkButton } from "#components/Button";
import { Columns } from "#components/Chart";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice } from "#components/Filter";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { QrCode } from "#components/QrCode";
import { Figures, Head, Part } from "#components/Record";
import { Day, Facts, type Mood, Moment, Pager, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { isOnErrand } from "#domain/Access";
import {
  AffiliateChoice,
  type AffiliateProgram,
  type AffiliateTerms,
  type AffiliateView,
  type CommissionState,
  stateOf,
} from "#domain/Affiliates";
import { Charge } from "#domain/Charge";
import type { Currency } from "#domain/Money";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Payout, WaitingPayouts } from "./Payouts.ts";

const from = { ...queries, group: "affiliate" } as const;

class GetAffiliate extends UiHttpApi.QueryService<GetAffiliate>()("customer/GetAffiliate", {
  ...from,
  endpoint: "get",
}) {}
class GetProgram extends UiHttpApi.QueryService<GetProgram>()("customer/GetProgram", {
  ...from,
  endpoint: "program",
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
class RenameAffiliate extends UiHttpApi.CommandService<RenameAffiliate>()("customer/RenameAffiliate", {
  ...commands,
  group: "affiliate",
  endpoint: "rename",
}) {}

const JoinForm = Form.about("JoinForm", Schema.Null, {
  input: AffiliateChoice,
  command: JoinAffiliates,
  args: (payload) => ({ payload }),
});
const CodeForm = Form.about("AffiliateCodeForm", Schema.Null, {
  input: AffiliateChoice,
  command: RenameAffiliate,
  args: (payload) => ({ payload }),
});

const moods: Readonly<Record<CommissionState, Mood>> = { maturing: "warn", payable: "good", takenBack: "quiet" };

/** Whether some product earns something else than the others, which has to be said. */
const isVaried = ({ commission, products: promoted, recurring }: AffiliateProgram) => {
  const usual: AffiliateTerms = { commission, recurring };
  return Array.some(promoted, ({ terms }) => !Equal.equals(terms, usual));
};

const Message = UiSchema.TaggedEnum({ PaidOut: {} });

const { Affiliate: address } = Router.navigable(CustomerRoute);

export const Affiliate = Html.component({
  name: "Affiliate",
  props: Schema.Struct({ route: CustomerRoute.subset(["Affiliate"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    affiliate: { query: GetAffiliate, args: () => ({}) },
    program: { query: GetProgram, args: () => ({}) },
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
})
  .make({
    init: () => null,
    update: { PaidOut: ($) => $.run(address.push({}).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { document, vocabulary } = messages;
      const { affiliate: own, payouts: labels } = texts.billing;
      const { route } = h.props;
      const { search } = route;

      /** What is earned with a payment: a share of it, or always the same. */
      const chargeText = (charge: Charge, currency: Currency) =>
        Charge.match(charge, {
          Share: ({ rate }) => format.rate(rate),
          Fixed: ({ amount }) => format.money({ amount, currency }),
        });

      /** The conditions that count most, in one line. */
      const conditions = ({ commission, maturesAfter, minimum, remembersFor }: AffiliateProgram) =>
        Figures(h, [
          [own.rate, chargeText(commission, minimum.currency)],
          [own.remembersFor, format.days(remembersFor)],
          [own.maturesAfter, format.days(maturesAfter)],
          [own.minimum, format.money(minimum)],
        ]);

      const products = ({ minimum, products: promoted }: AffiliateProgram) =>
        Part(
          h,
          { title: own.commissions },
          Table(h, words, {
            rows: promoted,
            key: ({ slug }) => slug,
            empty: { add: null },
            columns: [
              {
                name: own.product,
                cell: ({ group, name, slug: product }) =>
                  h.a
                    .attr("href", CustomerRoute.Product.href({ params: { group, product } }))
                    .children(words.translate(name)),
              },
              {
                name: own.price,
                isNumber: true,
                cell: ({ cycle, price }) => texts.store.price[cycle](format.money(price)),
              },
              {
                name: own.rate,
                isNumber: true,
                cell: ({ terms }) => (terms === null ? null : chargeText(terms.commission, minimum.currency)),
              },
              { name: own.commission, isNumber: true, cell: ({ commission }) => format.money(commission) },
            ],
          }),
        );

      const invitation = (program: AffiliateProgram) => {
        const { maturesAfter, recurring, remembersFor, toBank } = program;
        return h.div.class("stack stack-l").children(
          conditions(program),
          h.div.class("columns-l columns").children(
            h.div.class("stack stack-l").children(
              products(program),
              Part(
                h,
                { title: own.conditions },
                Facts(h, [
                  [own.remembersFor, own.afterVisit(format.days(remembersFor))],
                  [own.earnedWith, recurring ? own.everyPayment : own.firstPayment],
                  [own.notEarnedWith, own.exclusions],
                  [own.basis, own.untaxed],
                  [own.maturesAfter, own.afterPayment(format.days(maturesAfter))],
                  [own.refund, own.refunded],
                  [own.payout, toBank ? own.asCreditOrToBank : own.asCredit],
                ]),
              ),
            ),
            h.section.class("stack").children(
              h.h2(own.join),
              JoinForm(h, {
                props: { subject: null, initial: { code: "" }, success: null },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.text(fields.cell("code"), { label: own.code }),
                    fields.submit(own.join, "main"),
                  );
                },
              }),
            ),
          ),
        );
      };

      /** The link that is given to others. It can lead straight to a product. */
      const linkTo = ({ code, link }: AffiliateView): string =>
        new URL(CustomerRoute.Referral.href({ params: { code }, search: Struct.pick(search, ["to"]) }), link).href;

      const sharing = (affiliate: AffiliateView, program: AffiliateProgram) =>
        h.section.class("stack").children(
          h.h2(own.link),
          Copyable(h, { props: { text: linkTo(affiliate) } }),
          Filter(
            h,
            FilterChoice({
              label: own.target,
              name: "to",
              value: search.to === undefined ? undefined : Array.join(search.to, ""),
              none: own.store,
              options: Array.map(program.products, ({ group, name, slug }) => ({
                value: `${group}/${slug}`,
                label: words.translate(name),
              })),
            }),
          ),
          CodeForm(h, {
            props: { subject: null, initial: { code: affiliate.code }, success: messages.common.saved },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("code"), { label: own.code }),
                h.div.class("row").children(
                  fields.save("side"),
                  LinkButton(h, {
                    label: own.qr,
                    icon: "qr",
                    href: CustomerRoute.Affiliate.href({ search: { ...search, form: "qr" } }),
                  }),
                ),
              );
            },
          }),
        );

      const lately = ({ lately: { orders, takenBack, visitors } }: AffiliateView) => {
        const visits = Array.reduce(visitors, 0, (sum, { count }) => sum + count);
        return h.section.class("stack").children(
          h.h2(own.visits),
          Columns(
            h,
            own.lately(format.number(visits), format.number(orders), format.number(takenBack)),
            Array.map(visitors, ({ count, month }) => ({
              label: format.monthInShort(month),
              value: count,
              written: format.number(count),
            })),
          ),
        );
      };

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
                    name: own.product,
                    cell: ({ isRenewal, product }) => {
                      if (product === null) return h.span.class("faint").children(messages.common.erased);
                      return isRenewal ? own.renewal(words.translate(product)) : words.translate(product);
                    },
                  },
                  { name: own.paid, isNumber: true, cell: ({ paid }) => format.money(paid) },
                  { name: own.rate, isNumber: true, cell: ({ rate }) => (rate === null ? null : format.rate(rate)) },
                  {
                    name: own.state,
                    cell: (entry) => {
                      const state = stateOf(entry, today);
                      return Status(h, moods[state], vocabulary.commissionState[state]);
                    },
                  },
                  {
                    name: own.maturesOn,
                    cell: ({ maturesOn, reversed }) =>
                      maturesOn === null || reversed ? null : Day(h, words, maturesOn),
                  },
                  { name: own.commission, isNumber: true, cell: ({ amount }) => format.money(amount) },
                ],
              }),
              Pager(h, words, search.commissions, nextOf(found), ({ before }) =>
                CustomerRoute.Affiliate.href({
                  search: {
                    ...Struct.omit(search, ["commissions"]),
                    ...(before === undefined ? {} : { commissions: before }),
                  },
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
              Pager(h, words, search.payouts, nextOf(found), ({ before }) =>
                CustomerRoute.Affiliate.href({
                  search: {
                    ...Struct.omit(search, ["payouts"]),
                    ...(before === undefined ? {} : { payouts: before }),
                  },
                }),
              ),
            ),
          ),
        );

      const details = (affiliate: AffiliateView, program: AffiliateProgram) =>
        h.div.class("stack stack-l").children(
          Figures(h, [
            [own.payable, h.span.class("figure").children(format.money(affiliate.payable))],
            [own.maturing, h.span.class("figure").children(format.money(affiliate.maturing))],
            [own.paidOut, h.span.class("figure").children(format.money(affiliate.paidOut))],
            [own.customers, h.span.class("figure").children(format.number(affiliate.customers))],
          ]),
          conditions(program),
          WaitingPayouts(h, { props: { source: "commission", waiting: affiliate.payouts.waiting } }),
          h.div.class("columns-l columns").children(sharing(affiliate, program), lately(affiliate)),
          commissions(),
          isVaried(program) && products(program),
          payouts(),
        );

      /** Staff who are there for the customer need not wait for the minimum. */
      const canPayOut = ({ payable }: AffiliateView, { minimum }: AffiliateProgram) =>
        payable.amount > 0 && (payable.amount >= minimum.amount || isOnErrand(visit.session));

      const front = (affiliate: AffiliateView, program: AffiliateProgram) => {
        const back = CustomerRoute.Affiliate.href({ search: Struct.omit(search, ["form"]) });
        const isPaying = search.form === "payout" && canPayOut(affiliate, program);
        const isScanned = search.form === "qr";
        return Front(h, {
          props: { name: "form", title: isPaying ? own.payOut : isScanned ? own.qr : null },
          slots: {
            form: isPaying
              ? Payout(h, {
                  props: {
                    source: "commission",
                    available: affiliate.payable,
                    minimum: program.minimum,
                    toBank: affiliate.payouts.offer !== null,
                    kept: affiliate.payouts.offer?.account ?? null,
                    back,
                  },
                  onEmit: { Requested: () => Message.PaidOut() },
                })
              : isScanned && QrCode(h, { label: own.qr, text: linkTo(affiliate) }),
          },
        });
      };

      return Page(h, {
        props: { title: texts.titles.Affiliate, isPrivate: true },
        view: (page) =>
          Loaded(h, words, h.queries.affiliate, (affiliate) =>
            Loaded(h, words, h.queries.program, (program) =>
              h.section.class("stack").children(
                Head(h, {
                  title: page.title(h.h1),
                  about: affiliate === null ? Status(h, "quiet", own.notJoined) : null,
                  actions:
                    affiliate === null
                      ? []
                      : [
                          canPayOut(affiliate, program) &&
                            LinkButton(h, {
                              label: labels.payOut,
                              look: "main",
                              href: CustomerRoute.Affiliate.href({ search: { ...search, form: "payout" } }),
                            }),
                          DownloadButton(h, visit.site, {
                            label: texts.products.export,
                            path: addresses.affiliate.commissionsFile(),
                          }),
                        ],
                }),
                affiliate !== null && front(affiliate, program),
                affiliate !== null
                  ? details(affiliate, program)
                  : visit.site.affiliates
                    ? invitation(program)
                    : h.p(own.closed),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetAffiliate.layer,
      GetProgram.layer,
      ListCommissions.layer,
      ListPayouts.layer,
      JoinAffiliates.layer,
      RenameAffiliate.layer,
    ]),
  );
