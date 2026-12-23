import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Status, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { isBefore } from "#domain/CalendarDate";
import type { PromotionEntry } from "#domain/Promotions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { taken } from "../../Taken.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListPromotions extends UiHttpApi.QueryService<ListPromotions>()("staff/ListPromotions", {
  ...queries,
  group: "catalog",
  endpoint: "promotions",
}) {}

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
    ? Status(h, "quiet", promotions.over)
    : maxUses !== null && uses >= maxUses
      ? Status(h, "quiet", promotions.usedUp)
      : startsOn !== null && isBefore(today, startsOn)
        ? Status(h, "warn", promotions.planned)
        : Status(h, "good", promotions.running);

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
      const add = { label: titles.NewPromotion, href: StaffRoute.NewPromotion.href() };
      return Page(h, {
        props: { title: titles.Promotions },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Filter(h, FilterText({ label: own.code, name: "search", value: search.search })),
            Loaded(h, words, h.queries.promotions, (promotions) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: promotions.entries,
                  key: ({ id }) => id,
                  empty: search.search === undefined ? { add } : { text: words.messages.common.notFound, add: null },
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
