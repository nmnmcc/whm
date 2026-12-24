/** The credit of the account: how much there is, whether it pays new invoices by itself, and each change of it. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton, LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Front } from "#components/Front";
import { SettingLines } from "#components/Lines";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Several } from "#components/Several";
import { Empty, Moment, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { CreditKind, type CreditOffer, type CreditSummary, kindOf } from "#domain/Credit";
import { creditContents } from "#localization/Cells";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CreditSwitch, GetCharging } from "./Charging.ts";
import { Payout, WaitingPayouts } from "./Payouts.ts";
import { TopUp } from "./TopUp.ts";

class SumUpCredit extends UiHttpApi.QueryService<SumUpCredit>()("customer/SumUpCredit", {
  ...queries,
  group: "billing",
  endpoint: "creditSummary",
}) {}
class ListCredit extends UiHttpApi.QueryService<ListCredit>()("customer/ListCredit", {
  ...queries,
  group: "billing",
  endpoint: "credit",
}) {}

const Message = UiSchema.TaggedEnum({ PaidOut: {} });

const { Credit: address } = Router.navigable(CustomerRoute);

/** Whether there is credit that can be sent to a bank account. */
const isPayable = ({ payouts: { offer } }: CreditSummary) => offer !== null && offer.available.amount > 0;

export const Credit = Html.component({
  name: "Credit",
  props: Schema.Struct({ route: CustomerRoute.subset(["Credit"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    changes: { query: ListCredit, args: ({ props }) => ({ query: Struct.omit(props.route.search, ["form"]) }) },
    summary: { query: SumUpCredit, args: () => ({}) },
    charging: { query: GetCharging, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { PaidOut: ($) => $.run(address.push({}).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, naming, today } = words;
      const { common, document, vocabulary } = messages;
      const { credit: own, invoices } = texts.billing;
      const { before, form, ...selection } = h.props.route.search;
      const summary = Option.getOrNull(AsyncResult.value(h.queries.summary));
      const charging = Option.getOrNull(AsyncResult.value(h.queries.charging));
      const year = CalendarDate.yearOf(today);

      /** Why nothing can be added now, if that is so. */
      const refusal = ({ lacksOrder, maximum, minimum }: CreditOffer) => {
        if (lacksOrder) return own.lacksOrder;
        return maximum !== null && maximum < Math.max(1, minimum ?? 0) ? own.full : null;
      };
      const why = summary === null ? null : refusal(summary.offer);
      const isOffered = summary !== null && why === null;

      return Page(h, {
        props: { title: texts.titles.Credit, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              about: why,
              actions: [
                isOffered &&
                  LinkButton(h, {
                    label: own.buy,
                    look: "main",
                    href: CustomerRoute.Credit.href({ search: { ...selection, form: "add" } }),
                  }),
                summary !== null &&
                  isPayable(summary) &&
                  LinkButton(h, {
                    label: texts.billing.payouts.payOut,
                    href: CustomerRoute.Credit.href({ search: { ...selection, form: "payout" } }),
                  }),
                DownloadButton(h, visit.site, {
                  label: texts.products.export,
                  path: addresses.billing.creditFile({ query: selection }),
                }),
              ],
            }),
            Front(h, {
              props: { title: isOffered && form === "add" ? own.buy : null, name: "form" },
              slots: {
                form: summary !== null && TopUp(h, { props: { balance: summary.balance, offer: summary.offer } }),
              },
            }),
            Front(h, {
              key: "payout",
              props: {
                title: form === "payout" && summary !== null && isPayable(summary) ? texts.billing.payouts.title : null,
                name: "form",
              },
              slots: {
                form:
                  summary !== null &&
                  summary.payouts.offer !== null &&
                  Payout(h, {
                    props: {
                      source: "credit",
                      available: summary.payouts.offer.available,
                      minimum: summary.payouts.offer.minimum,
                      toBank: true,
                      kept: summary.payouts.offer.account,
                      back: CustomerRoute.Credit.href({}),
                    },
                    onEmit: { Requested: () => Message.PaidOut() },
                  }),
              },
            }),
            summary !== null &&
              Figures(h, [
                [own.balance, format.money(summary.balance)],
                [own.bought(year), format.money(summary.bought)],
                [own.used(year), format.money(summary.used)],
                [own.earned(year), summary.commission.amount > 0 ? format.money(summary.commission) : null],
                [own.limit, summary.limit === null ? null : format.money(summary.limit)],
              ]),
            summary !== null && WaitingPayouts(h, { props: { source: "credit", waiting: summary.payouts.waiting } }),
            charging !== null &&
              SettingLines(h, [
                {
                  key: "automatic",
                  name: own.automatic,
                  end: CreditSwitch(h, { props: charging }),
                },
              ]),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: selection.search }),
              FilterChoice({
                label: invoices.step,
                name: "kind",
                value: selection.kind,
                options: Array.map(CreditKind.literals, (value) => ({ value, label: vocabulary.creditKind[value] })),
              }),
              FilterChoice({
                label: common.payMethods.year,
                name: "year",
                value: selection.year,
                options: Array.map(summary?.years ?? [], (value) => ({ value, label: value })),
              }),
            ),
            Loaded(h, words, h.queries.changes, (changes) =>
              Array.isReadonlyArrayEmpty(changes.entries)
                ? Empty(h, {
                    text: Array.isReadonlyArrayEmpty(Struct.keys(selection)) ? own.empty : common.notFound,
                    add: null,
                  })
                : h.div.class("stack").children(
                    Several(
                      h,
                      words,
                      {
                        rows: changes.entries,
                        name: (change) => creditContents(words, naming, change),
                        actions: false,
                      },
                      List(h, words, {
                        label: texts.titles.Credit,
                        rows: changes.entries,
                        name: (change) => creditContents(words, naming, change),
                        href: () => null,
                        first: { name: texts.billing.owed.contents },
                        columns: [
                          { name: document.day, cell: (within, { createdAt }) => Moment(within, words, createdAt) },
                          { name: invoices.step, cell: (_, { reason }) => vocabulary.creditKind[kindOf(reason)] },
                          {
                            name: invoices.invoice,
                            cell: (within, { invoice }) =>
                              invoice === null
                                ? null
                                : within.a
                                    .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } }))
                                    .children(invoice.number),
                          },
                          {
                            name: document.amount,
                            isNumber: true,
                            isBeside: true,
                            cell: (_, { amount }) => format.moneyChange(amount),
                          },
                          { name: own.balance, isNumber: true, cell: (_, { balance }) => format.money(balance) },
                        ],
                      }),
                    ),
                    Pager(h, words, before, nextOf(changes), (more) =>
                      CustomerRoute.Credit.href({ search: { ...selection, ...more } }),
                    ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCredit.layer, SumUpCredit.layer, GetCharging.layer]));
