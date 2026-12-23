/** All that the account pays for again and again, with what comes of it within a year. */
import { Array, Option, Order, pipe, Schema, String, Struct } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Columns } from "#components/Chart";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Day } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Money } from "#domain/Money";
import type { Installment, OutlookEntry } from "#domain/Renewals";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { addresses } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { methodName } from "../billing/Charged.ts";
import { kindOf, nameOf } from "./Name.ts";
import { GetOutlook } from "./Queries.ts";
import { Renew } from "./Renew.ts";
import { RenewalTable } from "./RenewalTable.ts";

/** The sum of some amounts, all of which are in the currency of the account. */
const sumOf = (all: ReadonlyArray<Money>): Option.Option<Money> =>
  Option.map(Array.head(all), ({ currency }) => ({
    amount: Amount.sumAll(Array.map(all, Struct.get("amount"))),
    currency,
  }));

const pricesOf = Array.map(Struct.get<Installment, "price">("price"));

/** What is charged by itself next, and on which day. */
const nextCharge = (entries: ReadonlyArray<OutlookEntry>) => {
  const charged = Array.flatMap(entries, ({ method, payments }) =>
    method === null ? [] : Array.map(payments, (payment) => ({ ...payment, method })),
  );
  const days = Array.map(charged, Struct.get("day"));
  return pipe(
    Array.head(Array.sort(days, Order.String)),
    Option.flatMap((day) => {
      const then = Array.filter(charged, (payment) => payment.day === day);
      return Option.all({ day: Option.some(day), first: Array.head(then), sum: sumOf(pricesOf(then)) });
    }),
  );
};

/** What is due in each of twelve months. What is late already counts for the first. */
const inMonths = ({ today }: Pick<Wording, "today">, payments: ReadonlyArray<Installment>) => {
  const months = Array.makeBy(12, (index) => CalendarDate.addMonths(today, index, 1));
  return Array.map(months, (month, index) => ({
    month,
    prices: pricesOf(
      Array.filter(payments, ({ day }) => {
        const own = String.slice(0, 7)(day);
        const of = String.slice(0, 7)(month);
        return own === of || (index === 0 && own < of);
      }),
    ),
  }));
};

/** What one thing comes to: how often it is paid for, if that is always the same. */
const madeOf = (words: Wording, texts: CustomerTexts, { payments, what }: OutlookEntry): string => {
  const { format } = words;
  const [first, ...others] = payments;
  const name = nameOf(words, what);
  const isRepeated =
    first !== undefined && others.length > 0 && Array.every(others, ({ price }) => price.amount === first.price.amount);
  const kind = isRepeated
    ? texts.renewals.times(format.number(payments.length), format.money(first.price))
    : kindOf(words, texts, what);
  return kind === "" ? name : `${name} · ${kind}`;
};

export const Renewals = Html.component({
  name: "Renewals",
  props: Schema.Struct({ route: CustomerRoute.subset(["Renewals"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { outlook: { query: GetOutlook, args: () => ({ query: {} }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { common, document } = messages;
      const { frame, renewals: own, titles } = texts;
      const { session, site } = visit;
      const { renew = [] } = h.props.route.search;

      return Page(h, {
        props: { title: titles.Renewals, isPrivate: true },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                session !== null &&
                  mayAccess(session, "billing") &&
                  site.keepsPayMethods &&
                  LinkButton(h, { label: titles.PayMethods, href: CustomerRoute.PayMethods.href() }),
                LinkButton(h, {
                  label: "CSV",
                  icon: "download",
                  href: addresses.account.renewalsFile(),
                }).attrs({ rel: "external", download: "" }),
              ],
            }),
            Loaded(h, words, h.queries.outlook, ({ entries }) => {
              const payments = Array.flatMap(entries, Struct.get("payments"));
              const sum = sumOf(pricesOf(payments));
              const none = Option.map(Array.head(entries), ({ price }) => ({ ...price, amount: Amount.zero }));
              const next = nextCharge(entries);
              const months = inMonths(words, payments);
              const open = Array.filter(entries, ({ what }) => Array.contains<string>(renew, what.id));
              return h.div.class("stack stack-l").children(
                Option.isSome(none) &&
                  Figures(h, [
                    [
                      own.nextCharge,
                      Option.match(next, { onNone: () => null, onSome: ({ day }) => Day(h, words, day) }),
                    ],
                    [
                      document.amount,
                      Option.match(next, { onNone: () => null, onSome: ({ sum: due }) => format.money(due) }),
                    ],
                    [
                      common.payMethods.method,
                      Option.match(next, { onNone: () => null, onSome: ({ first }) => methodName(first.method) }),
                    ],
                    [own.inAYear, format.money(Option.getOrElse(sum, () => none.value))],
                  ]),
                session !== null &&
                  Part(
                    h,
                    { title: frame.areas.products },
                    RenewalTable(h, words, texts, session, entries, {
                      text: own.empty,
                      add: mayAccess(session, "orders")
                        ? { label: texts.services.list.order, href: CustomerRoute.Store.href() }
                        : null,
                    }),
                  ),
                Option.isSome(sum) &&
                  Beside(
                    h,
                    [
                      Part(
                        h,
                        { title: own.total },
                        h.ul.class("brief").children(
                          ...Array.flatMap(entries, (entry) =>
                            Option.match(sumOf(pricesOf(entry.payments)), {
                              onNone: () => [],
                              onSome: (paid) => [
                                h.li
                                  .key(entry.what.id)
                                  .children(
                                    h.span.children(madeOf(words, texts, entry)),
                                    h.span.class("number").children(format.money(paid)),
                                  ),
                              ],
                            }),
                          ),
                        ),
                        h.p
                          .class("sum-total")
                          .children(h.span(own.inAYear), h.strong.class("figure").children(format.money(sum.value))),
                      ),
                    ],
                    Part(
                      h,
                      {
                        title: format.monthSpan({ from: today, until: CalendarDate.addMonths(today, 11, 1) }),
                      },
                      Columns(
                        h,
                        own.monthly(sum.value.currency.code),
                        Array.map(months, ({ month, prices }) => {
                          const due = Option.getOrElse(sumOf(prices), () => ({ ...sum.value, amount: Amount.zero }));
                          return {
                            label: format.monthInShort(month),
                            value: due.amount,
                            written: format.money(due),
                          };
                        }),
                      ),
                    ),
                  ),
                Front(h, {
                  props: {
                    title: Array.match(open, {
                      onEmpty: () => null,
                      onNonEmpty: ([{ what }, ...others]) =>
                        Array.isReadonlyArrayEmpty(others)
                          ? own.form.title(nameOf(words, what))
                          : own.form.several(format.number(open.length)),
                    }),
                    name: "renew",
                  },
                  slots: {
                    form: Array.match(open, {
                      onEmpty: () => null,
                      onNonEmpty: (those) => Renew(h, { key: Array.join(renew, " "), props: { entries: those } }),
                    }),
                  },
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(GetOutlook.layer));
