/** Customers who bring others, with what they have earned, and the payment of those who have enough. */
import { Array, Option, Result, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterText } from "#components/Filter";
import { Close, Front } from "#components/Front";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import * as Several from "#components/Several";
import { Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { AffiliateEntry, type AffiliateFigures, type AffiliateStanding } from "#domain/Affiliates";
import { AffiliateId } from "#domain/Ids";
import { Refusals } from "#domain/Several";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { NewAffiliateForm } from "./AffiliateForms.ts";
import { CommissionPayouts, isPayable, totalsOf } from "./CommissionPayouts.ts";
import { commissionText, refusalsOf } from "./CommissionTexts.ts";

const from = { ...queries, group: "staffAffiliates" } as const;

class ListAffiliates extends UiHttpApi.QueryService<ListAffiliates>()("staff/ListAffiliates", {
  ...from,
  endpoint: "list",
}) {}
class SumAffiliates extends UiHttpApi.QueryService<SumAffiliates>()("staff/SumAffiliates", {
  ...from,
  endpoint: "figures",
}) {}

const Route = StaffRoute.subset(["Affiliates"]);
const Refused = { refused: Refusals(Schema.String) };
const needs = "billing.change";

const PaidChosen = UiSchema.TaggedEnum({ Paid: Refused });

/** What can be done with those that are chosen in the list. */
const ChosenAffiliates = Html.component({
  name: "ChosenAffiliates",
  props: Schema.Struct({ route: Route, chosen: Schema.NonEmptyArray(AffiliateEntry) }),
  model: Schema.Null,
  message: PaidChosen,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: {
      Paid: ($, { refused }) =>
        $.run(Close.make({ name: "form" }).pipe(Command.asNoop)).send(Several.Chosen, Several.Worked({ refused })),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { affiliate, affiliates: own } = texts.billing;
      const { chosen, route } = h.props;
      const { form, ...search } = route.search;
      const payable = Array.filter(chosen, isPayable);
      if (!Array.isReadonlyArrayNonEmpty(payable)) return h.span(own.nothingToPay);
      return h.div.class("as-is").children(
        // Whoever has nothing to get is left out, as the amount and the form say.
        Opening(h, {
          props: {
            label: own.pay(words.format.list(Array.map(totalsOf(payable), words.format.money))),
            needs,
            href: StaffRoute.Affiliates.href({ search: { ...search, form: "pay" } }),
          },
        }),
        Front(h, {
          props: { name: "form", title: form === "pay" ? affiliate.settle : null },
          slots: {
            form:
              form === "pay"
                ? CommissionPayouts(h, {
                    props: { affiliates: payable, back: StaffRoute.Affiliates.href({ search }) },
                    onEmit: { Sent: PaidChosen.Paid },
                  })
                : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide(Close.layer));

const Message = UiSchema.TaggedEnum({ Paid: Refused, Enrolled: { id: AffiliateId } });

const { Affiliate: page, Affiliates: list } = Router.navigable(StaffRoute);

export const Affiliates = Html.component({
  name: "Affiliates",
  props: Schema.Struct({ route: Route }),
  model: Schema.Struct(Refused),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    affiliates: {
      query: ListAffiliates,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["form"]) }),
    },
    figures: { query: SumAffiliates, args: () => ({}) },
  },
})
  .make({
    init: () => ({ refused: [] }),
    update: {
      Paid: ($, { refused }) =>
        $.set({ refused }).run(list.push({ search: Struct.omit($.props.route.search, ["form"]) }).pipe(Command.asNoop)),
      Enrolled: ($, { id }) => $.run(page.push({ params: { id } }).pipe(Command.asNoop)),
    },
    view: (h, { refused }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { billing, titles } = texts;
      const { affiliate, affiliates: own } = billing;
      const { form, ...filter } = h.props.route.search;
      const { before, ...search } = filter;
      const back = StaffRoute.Affiliates.href({ search: filter });
      const mayChange = visit.may(needs);
      const figures = Option.getOrNull(AsyncResult.value(h.queries.figures));

      const shelf = (standing: AffiliateStanding | undefined, label: string) => ({
        label,
        count: figures === null ? undefined : format.number(figures.counts[standing ?? "all"]),
        isCurrent: filter.standing === standing,
        href: StaffRoute.Affiliates.href({
          search: { ...Struct.omit(search, ["standing"]), ...(standing === undefined ? {} : { standing }) },
        }),
      });

      const money = (all: AffiliateFigures["money"], which: keyof AffiliateFigures["money"][number]) =>
        format.list(
          Array.filterMap(all, (one) =>
            one[which].amount === 0 ? Result.failVoid : Result.succeed(format.money(one[which])),
          ),
        );
      const summary = (all: AffiliateFigures) =>
        Figures(h, [
          [own.payable, money(all.money, "payable")],
          [own.maturing, money(all.money, "maturing")],
          [own.paidThisYear, money(all.money, "paidOut")],
          [own.brought, money(all.money, "brought")],
          [affiliate.commission, commissionText(words, visit.site.currencies, all.commission)],
          [own.minimum, format.money(all.minimum)],
        ]);

      return Page(h, {
        props: { title: titles.Affiliates },
        view: (head) =>
          h.section.class("stack").children(
            Head(h, {
              title: head.title(h.h1),
              actions: [
                figures !== null &&
                  figures.counts.reached > 0 &&
                  Opening(h, {
                    key: "pay",
                    props: {
                      label: affiliate.settle,
                      icon: "payment",
                      look: "main",
                      needs,
                      href: StaffRoute.Affiliates.href({ search: { standing: "reached", form: "all" } }),
                    },
                  }),
                figures?.isOn === true &&
                  Opening(h, {
                    key: "new",
                    props: {
                      label: own.add,
                      icon: "add",
                      needs,
                      href: StaffRoute.Affiliates.href({ search: { ...filter, form: "new" } }),
                    },
                  }),
                visit.sees("Settings") &&
                  LinkButton(h, {
                    label: titles.Settings,
                    icon: "settings",
                    href: StaffRoute.Settings.href({ params: { section: "affiliates" } }),
                  }),
              ],
            }),
            figures?.isOn === false && h.p.class("notice notice-info").children(own.off),
            refusalsOf(h, words, refused, (id) =>
              Option.match(
                Option.flatMap(AsyncResult.value(h.queries.affiliates), ({ entries }) =>
                  Array.findFirst(entries, (one) => one.id === id),
                ),
                { onNone: () => null, onSome: ({ customer }) => customer.name },
              ),
            ),
            figures !== null && summary(figures),
            Views(h, own.views, [
              shelf(undefined, common.all),
              shelf("reached", own.reached),
              shelf("below", own.below),
            ]),
            Filter(h, FilterText({ label: own.search, name: "search", value: filter.search })),
            Loaded(h, words, h.queries.affiliates, (affiliates) => {
              const { entries } = affiliates;
              const payable = Array.filter(entries, isPayable);
              const all = form === "all" && Array.isReadonlyArrayNonEmpty(payable) ? payable : null;
              return h.div.class("stack").children(
                Several.Several(
                  h,
                  words,
                  {
                    rows: entries,
                    name: ({ customer }) => customer.name,
                    actions:
                      mayChange &&
                      ((chosen) => [
                        Array.isReadonlyArrayNonEmpty(chosen) &&
                          ChosenAffiliates(h, { props: { route: h.props.route, chosen } }),
                      ]),
                  },
                  List(h, words, {
                    label: titles.Affiliates,
                    rows: entries,
                    name: ({ customer }) => customer.name,
                    href: ({ id }) => StaffRoute.Affiliate.href({ params: { id } }),
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(search)) ? common.nothing : common.notFound,
                    first: { name: titles.Affiliate },
                    columns: [
                      { name: own.code, cell: (row, { code }) => row.code(code) },
                      { name: own.way, cell: (_row, { account }) => (account === null ? own.credit : own.bank) },
                      { name: own.visitors, isNumber: true, cell: (_row, { visitors }) => format.number(visitors) },
                      { name: own.customers, isNumber: true, cell: (_row, { customers }) => format.number(customers) },
                      { name: own.maturing, isNumber: true, cell: (_row, { maturing }) => format.money(maturing) },
                      { name: own.payable, isNumber: true, cell: (_row, { payable: due }) => format.money(due) },
                      { name: own.paidOut, isNumber: true, cell: (_row, { paidOut }) => format.money(paidOut) },
                    ],
                  }),
                ),
                Pager(h, words, before, nextOf(affiliates), (more) =>
                  StaffRoute.Affiliates.href({ search: { ...search, ...more } }),
                ),
                Front(h, {
                  props: {
                    name: "form",
                    title: mayChange && form === "new" ? own.add : mayChange && all !== null ? affiliate.settle : null,
                  },
                  slots: {
                    form:
                      mayChange && form === "new"
                        ? NewAffiliateForm(h, {
                            key: "new",
                            props: { back },
                            onEmit: { Enrolled: ({ id }) => Message.Enrolled({ id }) },
                          })
                        : mayChange && all !== null
                          ? CommissionPayouts(h, {
                              key: "all",
                              props: { affiliates: all, back },
                              onEmit: { Sent: Message.Paid },
                            })
                          : null,
                  },
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListAffiliates.layer, SumAffiliates.layer]));
