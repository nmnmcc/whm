/** The extensions of domains with what they cost customers and the operator, and what staff do with several of them. */
import { Array, DateTime, Option, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Front } from "#components/Front";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Chosen, Several, Worked } from "#components/Several";
import { Empty, Moment, Status } from "#components/Show";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import { addDays, midnight } from "#domain/CalendarDate";
import type { Yearly } from "#domain/Costs";
import type { ExtensionEntry, UnsoldExtension } from "#domain/ExtensionPrices";
import { SomeExtensions } from "#domain/Extensions";
import type { Currency } from "#domain/Money";
import type { Extension } from "#domain/Text";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { type ExtensionsShown, StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ChangeExtensions } from "./ChangeExtensions.ts";
import { categoriesOf } from "./ExtensionForm.ts";
import { NewExtension } from "./NewExtension.ts";
import { GetCatalogChoices, GetCostState, ListExtensions, SellButton, SellExtensions } from "./Parts.ts";

class ListUnsold extends UiHttpApi.QueryService<ListUnsold>()("staff/ListUnsoldExtensions", {
  ...queries,
  group: "catalog",
  endpoint: "unsoldExtensions",
}) {}

/** Takes the extensions that are chosen off sale, or puts them on sale again. */
const Selling = Html.component({
  name: "SellingExtensions",
  props: Schema.Struct({
    subject: Schema.Struct({ extensions: SomeExtensions, isOnSale: Schema.Boolean }),
    label: Schema.String,
  }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Done: {} }),
}).make({
  init: () => null,
  update: { Done: ($) => $.send(Chosen, Worked({ refused: [] })) },
  view: (h) => SellButton(h, { props: { ...h.props, look: "side" }, onEmit: { Done: () => ({ _tag: "Done" }) } }),
});

/** For how many years prices are shown, as nobody compares all ten. */
const shownYears = [1, 2, 3, 5, 10];
/** For how many days a cost counts as changed. */
const recently = 30;

/** Lists have an ID for each row, and an extension is its own. */
const withId = <A extends { readonly extension: Extension }>(rows: ReadonlyArray<A>) =>
  Array.map(rows, (row) => ({ ...row, id: row.extension }));

const { Extensions: address } = Router.navigable(StaffRoute);

/** What was open in front of the list is done, and the list is there without it. */
const Message = UiSchema.TaggedEnum({ Finished: {} });

export const Extensions = Html.component({
  name: "Extensions",
  props: Schema.Struct({ route: StaffRoute.subset(["Extensions"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    extensions: {
      query: ListExtensions,
      args: ({ props: { route } }) => ({ query: Struct.pick(route.search, ["currency", "years"]) }),
    },
    state: { query: GetCostState, args: () => ({}) },
    choices: { query: GetCatalogChoices, args: () => ({}) },
    unsold: {
      query: ListUnsold,
      args: ({ props: { route } }) => {
        const { registrar, show } = route.search;
        return show === "unsold" && registrar !== undefined ? { params: { registrar } } : undefined;
      },
    },
  },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) =>
        $.run(address.push({ search: Struct.omit($.props.route.search, ["edit", "several"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, titles } = texts;
      const { format, messages, naming } = words;
      const own = catalog.extensions;
      const { search } = h.props.route;
      const { category, currency: code, edit, registrar, show } = search;
      /** Only one form stands in front of the list, whatever the address says. */
      const several = edit === undefined ? (search.several ?? []) : [];
      const closed = Struct.omit(search, ["edit", "several"]);
      const at = (next: typeof search) => StaffRoute.Extensions.href({ search: next });
      // The first currency is the default one.
      const [standard] = visit.site.currencies;
      const currency = Option.getOrElse(
        Array.findFirst(visit.site.currencies, (one) => one.code === code),
        () => standard,
      );
      const money = (amount: Amount | null, of: Currency | undefined = currency) =>
        amount === null || of === undefined ? "–" : format.money({ amount, currency: of });
      const mayChange = visit.may("catalog.change");
      const add = { label: titles.NewExtension, href: at({ ...closed, edit: "new" }) };
      const back = at(closed);
      const wantedText = String.toLowerCase(String.trim(search.search ?? ""));
      const isSought = ({ extension }: { readonly extension: Extension }) =>
        String.includes(wantedText)(format.host(extension)) || String.includes(wantedText)(extension);

      const Priced = (chosen: ReadonlyArray<{ readonly extension: Extension }>, from: typeof registrar) =>
        LinkButton(h, {
          label: own.pricing.set,
          icon: "currency",
          href: StaffRoute.ExtensionPrices.href({
            search: {
              extensions: Array.map(chosen, Struct.get("extension")),
              ...(from === undefined ? {} : { registrar: from }),
            },
          }),
        });

      const sold = (all: ReadonlyArray<ExtensionEntry>, choices: Parameters<typeof categoriesOf>[1]) => {
        const rows = Array.filter(
          all,
          (one) =>
            isIn[show === "unsold" ? "onSale" : (show ?? "onSale")](one) &&
            (registrar === undefined || one.registrar === registrar) &&
            (category === undefined || Array.contains(one.categories, category)) &&
            isSought(one),
        );
        const listed = withId(rows);
        const actions = (chosen: ReadonlyArray<(typeof listed)[number]>) => {
          const extensions = Array.map(chosen, Struct.get("extension"));
          const isOnSale = !Array.some(chosen, Struct.get("isOnSale"));
          return [
            Priced(chosen, undefined),
            LinkButton(h, {
              label: messages.common.edit,
              icon: "edit",
              href: at({ ...closed, several: extensions }),
            }),
            Array.isReadonlyArrayNonEmpty(extensions) &&
              Selling(h, { props: { subject: { extensions, isOnSale }, label: isOnSale ? own.sell : own.stop } }),
          ];
        };
        return [
          Filter(
            h,
            FilterText({ label: own.extension, name: "search", value: search.search }),
            FilterChoice({
              label: own.registrar,
              name: "registrar",
              value: registrar,
              options: Array.map(choices.registrars, (value) => ({ value, label: moduleName(value, naming) })),
            }),
            FilterChoice({
              label: own.categories,
              name: "category",
              value: category,
              options: categoriesOf(words, choices),
            }),
            FilterChoice({
              label: own.period,
              name: "years",
              value: search.years === undefined ? undefined : `${search.years}`,
              none: own.years(format.count(1)),
              options: Array.map(Array.drop(shownYears, 1), (count) => ({
                value: `${count}`,
                label: own.years(format.count(count)),
              })),
            }),
            FilterChoice({
              label: own.currency,
              name: "currency",
              value: code,
              none: standard?.code ?? "",
              options: Array.map(Array.drop(visit.site.currencies, 1), (one) => ({ value: one.code, label: one.code })),
            }),
          ),
          Several(
            h,
            words,
            { rows: listed, name: ({ extension }) => format.host(extension), actions: mayChange && actions },
            List(h, words, {
              label: titles.Extensions,
              rows: listed,
              name: ({ extension }) => format.host(extension),
              title: ({ extension }) => format.host(extension),
              href: ({ extension }) => StaffRoute.Extension.href({ params: { extension } }),
              empty: own.nothing,
              first: { name: own.extension },
              about: (within, { isOnSale, label }) => [
                label === null
                  ? null
                  : within.div.class("small faint").children(messages.vocabulary.extensionLabel[label]),
                isOnSale ? null : within.div.class("small").children(Status(within, "quiet", own.views.off)),
              ],
              columns: [
                {
                  name: own.registrar,
                  cell: (_, one) => (one.registrar === null ? own.noRegistrar : moduleName(one.registrar, naming)),
                },
                { name: titles.Domains, isNumber: true, cell: (_, one) => format.number(one.domains) },
                { name: own.cost, isNumber: true, cell: (_, { costs }) => money(costs.register) },
                { name: own.register, isNumber: true, cell: (_, { prices }) => money(prices.register) },
                { name: own.renew, isNumber: true, cell: (_, { prices }) => money(prices.renew) },
                { name: own.transfer, isNumber: true, cell: (_, { prices }) => money(prices.transfer) },
                {
                  name: own.margin,
                  isNumber: true,
                  cell: (row, { margins: { register } }) =>
                    row.span.class((register ?? 0) < 0 && "late").children(money(register)),
                },
                {
                  name: own.marginShare,
                  isNumber: true,
                  cell: (_, { costs, margins }) => {
                    const net = (margins.register ?? 0) + (costs.register ?? 0);
                    return margins.register === null || net <= 0 ? "–" : format.share(margins.register, net);
                  },
                },
              ],
            }),
          ),
        ] as const;
      };

      const unsoldAt = (all: ReadonlyArray<UnsoldExtension>, name: NonNullable<typeof registrar>) => {
        const listed = withId(Array.filter(all, isSought));
        const cost = (kind: keyof Yearly) => ({
          name: kind === "redemption" ? own.costs.redemption : own[kind],
          isNumber: true,
          cell: (_: unknown, { costs }: UnsoldExtension) => money(costs[kind], standard),
        });
        return [
          Filter(h, FilterText({ label: own.extension, name: "search", value: search.search })),
          Several(
            h,
            words,
            {
              rows: listed,
              name: ({ extension }) => format.host(extension),
              actions: mayChange && ((chosen) => [Priced(chosen, name)]),
            },
            List(h, words, {
              label: own.views.unsold,
              rows: listed,
              name: ({ extension }) => format.host(extension),
              title: ({ extension }) => format.host(extension),
              href: ({ extension }) =>
                mayChange
                  ? StaffRoute.ExtensionPrices.href({ search: { extensions: [extension], registrar: name } })
                  : null,
              empty: own.nothing,
              first: { name: own.extension },
              columns: [cost("register"), cost("renew"), cost("transfer"), cost("redemption")],
            }),
          ),
        ] as const;
      };

      const since = midnight(addDays(words.today, -recently));
      const isIn: Readonly<
        Record<Exclude<typeof ExtensionsShown.Type, "unsold"> | "onSale", (one: ExtensionEntry) => boolean>
      > = {
        onSale: Struct.get("isOnSale"),
        changed: ({ changedAt }) => changedAt !== null && DateTime.isGreaterThan(changedAt, since),
        byStaff: (one) => one.registrar === null,
        off: ({ isOnSale }) => !isOnSale,
      };

      return Page(h, {
        props: { title: titles.Extensions },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, { props: { ...add, needs: "catalog.change" } }),
                LinkButton(h, { label: titles.ExtensionCosts, href: StaffRoute.ExtensionCosts.href() }),
                LinkButton(h, { label: titles.ExtensionCategories, href: StaffRoute.ExtensionCategories.href() }),
              ],
            }),
            Front(h, {
              key: "new",
              props: { title: edit === undefined ? null : titles.NewExtension, name: "edit" },
              slots: {
                form:
                  edit !== undefined &&
                  NewExtension(h, { props: { back }, onEmit: { Started: () => Message.Finished() } }),
              },
            }),
            Front(h, {
              key: "several",
              props: {
                title: several.length > 0 ? own.change.title(format.count(several.length)) : null,
                name: "several",
              },
              slots: {
                form:
                  several.length > 0 &&
                  ChangeExtensions(h, {
                    key: Array.join(several, " "),
                    props: { extensions: several, back },
                    onEmit: { Changed: () => Message.Finished() },
                  }),
              },
            }),
            Loaded(
              h,
              words,
              AsyncResult.all({
                extensions: h.queries.extensions,
                state: h.queries.state,
                choices: h.queries.choices,
              }),
              ({ choices, extensions, state: { registrars, taxes } }) => {
                const count = (view: keyof typeof isIn) => format.number(Array.filter(extensions, isIn[view]).length);
                const rest = Struct.omit(search, ["show"]);
                const withoutRate = Array.dedupe(Array.flatMap(registrars, Struct.get("withoutRate")));
                const views = Array.map(["onSale", "changed", "byStaff", "off"] as const, (view) => ({
                  label: own.views[view],
                  count: count(view),
                  isCurrent: (show ?? "onSale") === view,
                  href: at(view === "onSale" ? rest : { ...rest, show: view }),
                }));
                const [first] = registrars;
                return h.div.class("stack").children(
                  Figures(h, [
                    [titles.Extensions, count("onSale")],
                    [titles.Domains, format.number(Array.reduce(extensions, 0, (sum, { domains }) => sum + domains))],
                    ...Array.map(
                      registrars,
                      ({ readAt, registrar: name }) =>
                        [
                          own.readFrom(moduleName(name, naming)),
                          readAt === null ? own.never : Moment(h, words, readAt),
                        ] as const,
                    ),
                    [
                      own.taxes,
                      taxes === null
                        ? null
                        : format.list(
                            Array.flatMap([taxes.tax1, taxes.tax2], ({ name, rate }) =>
                              rate > 0 ? [`${words.translate(name)} ${format.rate(rate)}`] : [],
                            ),
                          ),
                    ],
                  ]),
                  Array.isReadonlyArrayNonEmpty(withoutRate) &&
                    h.p.class("notice notice-warn").children(own.costs.withoutRate(format.list(withoutRate))),
                  Views(h, catalog.state, [
                    ...views,
                    ...(first === undefined
                      ? []
                      : [
                          {
                            label: own.views.unsold,
                            count: format.number(Array.reduce(registrars, 0, (sum, { unsold }) => sum + unsold)),
                            isCurrent: show === "unsold",
                            href: at({ show: "unsold", registrar: first.registrar }),
                          },
                        ]),
                  ]),
                  ...(show === "unsold"
                    ? [
                        (registrars.length > 1 || registrar === undefined) &&
                          Views(
                            h,
                            own.registrar,
                            Array.map(registrars, ({ registrar: name, unsold }) => ({
                              label: moduleName(name, naming),
                              count: format.number(unsold),
                              isCurrent: name === registrar,
                              href: at({ show, registrar: name }),
                            })),
                          ),
                        registrar !== undefined &&
                          Loaded(h, words, h.queries.unsold, (all) =>
                            h.div.class("stack").children(...unsoldAt(all, registrar)),
                          ),
                      ]
                    : Array.isReadonlyArrayEmpty(extensions)
                      ? [Empty(h, { text: own.nothing, add })]
                      : sold(extensions, choices)),
                );
              },
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListExtensions.layer,
      GetCostState.layer,
      GetCatalogChoices.layer,
      ListUnsold.layer,
      SellExtensions.layer,
    ]),
  );
