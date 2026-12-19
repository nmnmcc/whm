import { Array, Match, Option, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import { isBefore } from "#domain/CalendarDate";
import type { Discount } from "#domain/Discount";
import type { Currency } from "#domain/Money";
import type { PromotionEntry } from "#domain/Promotions";
import type { CurrencyCode } from "#domain/Text";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListPromotions extends UiHttpApi.QueryService<ListPromotions>()("staff/ListPromotions", {
  ...queries,
  group: "catalog",
  endpoint: "promotions",
}) {}

/** What a promotion takes off, in few words. */
const taken = (
  { format }: Wording,
  { promotions }: StaffTexts["catalog"],
  currencies: ReadonlyArray<Currency>,
  discount: Discount,
): string => {
  const money = (amount: Amount, code: CurrencyCode): string =>
    Option.match(
      Array.findFirst(currencies, (currency) => currency.code === code),
      { onNone: () => code, onSome: (currency) => format.money({ amount, currency }) },
    );
  return Match.valueTags(discount, {
    Percent: ({ rate }) => promotions.off(format.rate(rate)),
    Fixed: ({ amount, currency }) => promotions.off(money(amount, currency)),
    Override: ({ amount, currency }) => promotions.instead(money(amount, currency)),
    FreeSetup: () => promotions.kinds.FreeSetup,
  });
};

const period = (
  { format: { day } }: Wording,
  { promotions }: StaffTexts["catalog"],
  { endsOn, startsOn }: PromotionEntry,
): string =>
  startsOn === null
    ? endsOn === null
      ? promotions.always
      : promotions.until(day(endsOn))
    : endsOn === null
      ? promotions.from(day(startsOn))
      : promotions.between(day(startsOn), day(endsOn));

const State = <M>(
  h: Html.H<M>,
  { today }: Wording,
  { promotions }: StaffTexts["catalog"],
  { endsOn, maxUses, startsOn, uses }: PromotionEntry,
) =>
  endsOn !== null && isBefore(endsOn, today)
    ? Badge(h, "quiet", promotions.over)
    : maxUses !== null && uses >= maxUses
      ? Badge(h, "quiet", promotions.usedUp)
      : startsOn !== null && isBefore(today, startsOn)
        ? Badge(h, "warn", promotions.planned)
        : Badge(h, "good", promotions.running);

export const Promotions = Html.component({
  name: "Promotions",
  props: Schema.Struct({ route: StaffRoute.subset(["Promotions"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { promotions: { query: ListPromotions, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog: common, titles } = texts;
      const own = common.promotions;
      const { search } = h.props.route;
      const { number } = words.format;
      return Page(h, {
        props: { title: titles.Promotions },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: titles.NewPromotion, href: StaffRoute.NewPromotion.href() }),
            Filter(
              h,
              words,
              StaffRoute.Promotions.href(),
              FilterText(h, { label: own.code, name: "search", value: search.search }),
            ),
            Loaded(h, words, h.queries.promotions, (promotions) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: promotions.entries,
                  key: ({ id }) => id,
                  ...(search.search === undefined ? {} : { empty: words.messages.common.notFound }),
                  columns: [
                    {
                      name: own.code,
                      cell: ({ code, id }) =>
                        h.a.attr("href", StaffRoute.Promotion.href({ params: { id } })).children(code),
                    },
                    {
                      name: own.discount,
                      cell: ({ discount }) => taken(words, common, visit.site.currencies, discount),
                    },
                    { name: common.state, cell: (promotion) => State(h, words, common, promotion) },
                    { name: own.period, cell: (promotion) => period(words, common, promotion) },
                    {
                      name: own.uses,
                      isNumber: true,
                      cell: ({ maxUses, uses }) =>
                        maxUses === null ? number(uses) : own.usesOf(number(uses), number(maxUses)),
                    },
                  ],
                }),
                Pager(h, words, search.before, nextOf(promotions), (more) =>
                  StaffRoute.Promotions.href({ search: { ...search, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListPromotions.layer));
