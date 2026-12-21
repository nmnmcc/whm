/** What the rules of a form lead to, as they stand there at the moment. */
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Order, pipe, Schema, Struct } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import type { Wording } from "#components/Words";
import { Address } from "#domain/Address";
import { Amount } from "#domain/Amount";
import { Currency } from "#domain/Money";
import { Renewed, type SettingsForm } from "#domain/Settings";
import { charges, compute, isFree } from "#domain/Tax";
import { taxation } from "#domain/TaxRules";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListTaxRules } from "./Parts.ts";

type Values = typeof SettingsForm.Encoded;

/** The name and the address of the company, as a document begins with them. */
export const Letterhead = <M>(
  h: Html.H<M>,
  { setup }: StaffTexts,
  { companyAddress, companyName, companyTaxId }: Values,
) =>
  h.aside.class("card stack stays").children(
    h.h2(setup.settings.letterhead),
    h.div.class("stack").children(
      h.p(h.strong(companyName)),
      companyAddress !== null &&
        h.p.class("written").children(
          Array.join(
            Array.filter(
              [
                ...companyAddress.lines,
                Array.join(
                  Array.filter([companyAddress.postcode, companyAddress.locality], (part) => part !== ""),
                  " ",
                ),
              ],
              (line) => line !== "",
            ),
            "\n",
          ),
        ),
      companyTaxId !== "" && h.p(companyTaxId),
    ),
  );

/** Something that happens some days before or after a day. Nothing happens on a day that nobody has written yet. */
const on = (day: number | null, icon: string, text: string) =>
  day === null || !Number.isFinite(day) ? [] : [{ day, icon, text }];

/** What becomes of a renewal that stays unpaid, day by day around the day on which it is due. */
export const DueDates = <M>(
  h: Html.H<M>,
  { format, messages }: Wording,
  { settings, setup, titles }: StaffTexts,
  values: Values,
  /** The page with the other rules that take part in it. */
  other: "invoices" | "services",
) => {
  const own = setup.settings.timeline;
  // Cycles with days of their own are invoiced on those, and are named.
  const ownDays = Array.flatMap(Renewed.literals, (kind) => {
    const days = values.invoiceDaysFor[kind];
    const name = kind === "domains" ? titles.Domains : messages.vocabulary.cycle[kind];
    const text = values.applyCredit ? own.invoicedWithCreditFor(name) : own.invoicedFor(name);
    return on(days === null ? null : 0 - days, "receipt_long", text);
  });
  const othersAlike = Array.some(Renewed.literals, (kind) => values.invoiceDaysFor[kind] === null);
  // What is being typed may not be a number yet.
  const again = values.chargeAgain ?? { every: 0, times: 0 };
  const retries = Number.isInteger(again.times) && again.times > 0 ? Array.range(1, Math.min(again.times, 20)) : [];
  const events = [
    ...on(
      othersAlike ? 0 - values.invoiceDaysBefore : null,
      "receipt_long",
      values.applyCredit ? own.invoicedWithCredit : own.invoiced,
    ),
    ...ownDays,
    ...on(values.remindDaysBefore === null ? null : 0 - values.remindDaysBefore, "mail", own.reminded),
    ...on(0 - values.chargeDaysBefore, "credit_card", own.charged),
    ...Array.flatMap(retries, (time) =>
      on(time * again.every - values.chargeDaysBefore, "credit_card", own.chargedAgain),
    ),
    ...Array.flatMap(values.overdueNoticeDays, (day) => on(day, "notifications", own.noticed)),
    ...on(values.lateFee === null ? null : values.lateFee.after, "add_card", own.fee),
    ...on(values.suspendAfter, "pause_circle", own.suspended),
    ...on(values.terminateAfter, "delete", own.terminated),
  ];
  const days = Array.sort(Array.dedupe(Array.map(events, Struct.get("day"))), Order.Number);
  return h.aside.class("card stack stays").children(
    h.h2(own.title),
    h.ol.class("timeline").children(
      ...Array.map(days, (day) =>
        h.li
          .key(`${day}`)
          .attr("data-due", day === 0 ? "" : undefined)
          .children(
            h.p
              .class("timeline-day")
              .children(
                day === 0 ? own.due : day < 0 ? own.before(format.count(0 - day)) : own.after(format.count(day)),
              ),
            ...pipe(
              events,
              Array.filter((event) => event.day === day),
              Array.map(({ icon, text }) =>
                h.p.key(text).class("timeline-event").children(Icon(h, icon), h.span(text)),
              ),
            ),
          ),
      ),
    ),
    h.p(
      own.others,
      " ",
      h.a.attr("href", StaffRoute.Settings.href({ params: { section: other } })).children(settings.section[other]),
    ),
  );
};

/** What somebody pays at home for something that costs a hundred, with the tax rules that there are. */
export const TaxExample = Html.component({
  name: "TaxExample",
  props: Schema.Struct({
    /** Where the company is. */
    home: Address.mapFields(Struct.pick(["area", "country"])),
    currency: Currency,
    taxCompound: Schema.Boolean,
    taxInclusive: Schema.Boolean,
    taxPerLine: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { rules: { query: ListTaxRules, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { example } = texts.setup.settings;
      const { currency, home, ...rules } = h.props;
      const place = words.format.country(home.country);
      const money = (amount: Amount) => words.format.money({ amount, currency });
      const price = Amount.make(100 * 10 ** currency.decimals);
      const lines = [{ amount: price, taxable: true }];
      return h.section.class("stack").children(
        h.h2(example.title),
        Loaded(h, words, h.queries.rules, (all) => {
          const policy = taxation(all, { ...rules, taxes: true, companyAddress: home }, {}).policyFor({
            address: null,
            taxExempt: false,
            taxId: "",
            confirmedTaxId: null,
          });
          return isFree(policy)
            ? h.p(example.untaxed(place))
            : h.div
                .class("stack")
                .children(
                  h.p(example.about(place)),
                  Facts(h, [
                    [example.line, money(price)],
                    ...Array.map(
                      charges(policy, lines, words.translate),
                      ({ amount, name, rate }) => [`${name} ${words.format.rate(rate)}`, money(amount)] as const,
                    ),
                    [example.total, h.strong(money(compute(policy, lines).total))],
                  ]),
                );
        }),
      );
    },
  })
  .pipe(Component.provide([ListTaxRules.layer]));
