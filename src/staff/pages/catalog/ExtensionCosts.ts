/** What registrars have changed of what they ask for extensions, beside what customers pay and what a rule would make of it. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Several } from "#components/Several";
import { Moment, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import type { CostChange } from "#domain/ExtensionPrices";
import { RegistrarName } from "#domain/Modules";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCostState } from "./Parts.ts";

class ListCostChanges extends UiHttpApi.QueryService<ListCostChanges>()("staff/ListCostChanges", {
  ...queries,
  group: "catalog",
  endpoint: "costChanges",
}) {}
class ReadCosts extends UiHttpApi.CommandService<ReadCosts>()("staff/ReadCosts", {
  ...commands,
  group: "catalog",
  endpoint: "readCosts",
}) {}

const ReadButton = Action.make("ReadCostsButton", RegistrarName, {
  command: ReadCosts,
  needs: "catalog.change",
  args: (registrar) => ({ params: { registrar } }),
});

export const ExtensionCosts = Html.component({
  name: "ExtensionCosts",
  props: Schema.Struct({ route: StaffRoute.subset(["ExtensionCosts"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    state: { query: GetCostState, args: () => ({}) },
    changes: { query: ListCostChanges, args: ({ props: { route } }) => ({ query: route.search }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { titles } = texts;
      const { format, naming } = words;
      const { costs: ask, ...own } = texts.catalog.extensions;
      const { search } = h.props.route;
      const [currency] = visit.site.currencies;
      const money = (amount: Amount | null) =>
        amount === null || currency === undefined ? "–" : format.money({ amount, currency });
      const named = ({ extension, kind }: CostChange) =>
        `${format.host(extension)}, ${kind === "redemption" ? ask.redemption : own[kind]}`;

      const actions = (chosen: ReadonlyArray<CostChange>) => {
        // Those that are not sold here yet are registered where they are found, which can be one place only.
        const [registrar, ...others] = Array.dedupe(
          Array.flatMap(chosen, (one) => (one.isSold ? [] : [one.registrar])),
        );
        return [
          Array.isReadonlyArrayEmpty(others) &&
            LinkButton(h, {
              label: own.pricing.set,
              icon: "currency",
              href: StaffRoute.ExtensionPrices.href({
                search: {
                  extensions: Array.dedupe(Array.map(chosen, Struct.get("extension"))),
                  ...(registrar === undefined ? {} : { registrar }),
                },
              }),
            }),
        ];
      };

      return Page(h, {
        props: { title: titles.ExtensionCosts },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Loaded(h, words, h.queries.state, ({ registrars }) => {
              const withoutRate = Array.dedupe(Array.flatMap(registrars, Struct.get("withoutRate")));
              return h.div.class("stack").children(
                Head(h, {
                  title: page.title(h.h1),
                  actions: Array.map(registrars, ({ registrar }) =>
                    ReadButton(h, {
                      key: registrar,
                      props: {
                        subject: registrar,
                        label: ask.again(moduleName(registrar, naming)),
                        icon: "renew",
                        success: ask.done,
                      },
                    }),
                  ),
                }),
                Array.isReadonlyArrayEmpty(registrars) && h.p.class("notice").children(ask.none),
                Figures(
                  h,
                  Array.map(
                    registrars,
                    ({ readAt, registrar }) =>
                      [
                        own.readFrom(moduleName(registrar, naming)),
                        readAt === null ? own.never : Moment(h, words, readAt),
                      ] as const,
                  ),
                ),
                Array.isReadonlyArrayNonEmpty(withoutRate) &&
                  h.p.class("notice notice-warn").children(ask.withoutRate(format.list(withoutRate))),
                Filter(
                  h,
                  FilterText({ label: own.extension, name: "search", value: search.search }),
                  FilterChoice({
                    label: own.registrar,
                    name: "registrar",
                    value: search.registrar,
                    options: Array.map(registrars, ({ registrar: value }) => ({
                      value,
                      label: moduleName(value, naming),
                    })),
                  }),
                  FilterChoice({
                    label: ask.scope,
                    name: "show",
                    value: search.show,
                    none: ask.sold,
                    options: [{ value: "all", label: ask.all }],
                  }),
                ),
              );
            }),
            Loaded(h, words, h.queries.changes, ({ entries, isLast }) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  {
                    rows: entries,
                    name: named,
                    actions: visit.may("catalog.change") && actions,
                  },
                  List(h, words, {
                    label: titles.ExtensionCosts,
                    rows: entries,
                    name: named,
                    title: ({ extension }) => format.host(extension),
                    href: ({ extension, isSold, registrar }) =>
                      isSold
                        ? StaffRoute.Extension.href({ params: { extension } })
                        : visit.may("catalog.change")
                          ? StaffRoute.ExtensionPrices.href({ search: { extensions: [extension], registrar } })
                          : null,
                    empty: ask.nothing,
                    first: { name: own.extension },
                    about: (row, { kind }) => [
                      row.div.class("small faint").children(kind === "redemption" ? ask.redemption : own[kind]),
                    ],
                    columns: [
                      { name: ask.on, cell: (row, { changedAt }) => Moment(row, words, changedAt) },
                      { name: titles.Domains, isNumber: true, cell: (_, { domains }) => format.number(domains) },
                      { name: ask.before, isNumber: true, cell: (_, { before }) => money(before) },
                      { name: ask.after, isNumber: true, cell: (_, { after }) => money(after) },
                      { name: own.price, isNumber: true, cell: (_, { price }) => money(price) },
                      {
                        name: own.margin,
                        isNumber: true,
                        cell: (row, { margin }) => row.span.class((margin ?? 0) < 0 && "late").children(money(margin)),
                      },
                      { name: ask.byRule, isNumber: true, cell: (_, { byRule }) => money(byRule) },
                      {
                        name: ask.change,
                        isNumber: true,
                        cell: (_, { after, before }) =>
                          after === null || before === null ? "–" : format.shareChange(before, after),
                      },
                    ],
                  }),
                ),
                Pager(h, words, search.before, nextOf({ entries, isLast }), (more) =>
                  StaffRoute.ExtensionCosts.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetCostState.layer, ListCostChanges.layer, ReadCosts.layer]));
