/** One product: what it costs, how it sells, what of it is new, and what waits to be published. */
import { Array, Match, Option, pipe, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Front } from "#components/Front";
import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Beside, Figures, Part } from "#components/Record";
import { Empty, Facts } from "#components/Show";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";
import { endonyms, Language } from "#domain/Language";
import { type ProductVersion, pricesOf } from "#domain/Products";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { partNames, PostponeProductPart, UndoProductDraft, Waiting } from "./Drafts.ts";
import { frameLayers, frameQueries, inStore, ProductPage } from "./Frame.ts";
import { ListProducts } from "./Parts.ts";
import { Publishing } from "./Publishing.ts";
import { RetireForm, RetireInputs, RetireProduct } from "./Retiring.ts";
import { GetProductSales, Sales } from "./Sales.ts";

class ListProductVersions extends UiHttpApi.QueryService<ListProductVersions>()("staff/ListProductVersions", {
  ...queries,
  group: "catalog",
  endpoint: "productVersions",
}) {}

const { Product: address } = Router.navigable(StaffRoute);

/** What was in front of the page is done. */
const Message = UiSchema.TaggedEnum({ Settled: {} });

/** The timeline has room for so many days on which something changed. */
const mostEvents = 4;
/** The page has so many versions. */
const mostVersions = 8;

export const Product = Html.component({
  name: "Product",
  props: Schema.Struct({ route: StaffRoute.subset(["Product"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    ...frameQueries,
    products: { query: ListProducts, args: () => ({}) },
    versions: { query: ListProductVersions, args: ({ props: { route } }) => ({ params: route.params }) },
    sales: {
      query: GetProductSales,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.may("reports.recurring") ? { params: route.params } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: { Settled: ($) => $.run(address.replace({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, naming } = words;
      const { catalog: common, titles } = texts;
      const own = common.products;
      const { params, search } = h.props.route;
      const { vocabulary } = messages;
      const back = StaffRoute.Product.href({ params });
      const sales = Option.getOrNull(AsyncResult.value(h.queries.sales));

      return ProductPage(h, h.reads, h.queries, "Product", (known) => {
        const { draft, product } = known;
        const { delivery, id, name, payment, retirement, status, stock } = product;
        const products = Option.getOrElse(AsyncResult.value(h.queries.products), () => []);
        const entry = Array.findFirst(products, (one) => one.id === id);
        const replacement = Array.findFirst(products, (one) => one.id === retirement?.replacementId);
        const waiting = draft.changes.length;
        const [standard] = visit.site.currencies;
        const price = pipe(
          pricesOf(payment),
          Array.findFirst(({ currency }) => currency === standard?.code),
          Option.flatMap(({ cycle, price: amount }) =>
            standard === undefined
              ? Option.none()
              : Option.some(`${format.money({ amount, currency: standard })} · ${vocabulary.cycle[cycle]}`),
          ),
          Option.getOrElse(() => (payment._tag === "Free" ? vocabulary.payType.free : null)),
        );
        const names = partNames(texts);

        /** What a version is about: its first one, its price, its state, or whatever else changed. */
        const said = ({ number, parts, price: cost, status: became }: ProductVersion) =>
          number === 1
            ? own.firstPublished
            : Array.contains(parts, "payment") && cost !== null
              ? own.priceBecame(format.money(cost.amount))
              : Array.isReadonlyArrayEmpty(parts)
                ? common.status[became]
                : Array.join(
                    Array.map(parts, (part) => names[part]),
                    " · ",
                  );

        return h.div.class("stack stack-l").children(
          status === "draft" &&
            h.p
              .class("notice")
              .attr("role", "status")
              .children(search.copied === undefined ? own.draftNotice : own.copied),
          Front(h, {
            props: {
              title:
                search.do === "publish"
                  ? own.publish(format.count(waiting))
                  : search.do === "retire"
                    ? own.retireQuestion(words.translate(name))
                    : null,
              name: "do",
            },
            slots: {
              form:
                search.do === "publish"
                  ? Publishing(h, { props: { product, draft, back }, onEmit: { Published: () => Message.Settled() } })
                  : search.do === "retire" && Option.isSome(entry)
                    ? RetireForm(h, {
                        props: {
                          subject: id,
                          initial: {
                            on: retirement?.on ?? words.today,
                            replacementId: retirement?.replacementId ?? null,
                          },
                        },
                        onEmit: { Sent: () => Message.Settled() },
                        view: (form) => RetireInputs(h, words, texts, form, { back, entry: entry.value, products }),
                      })
                    : null,
            },
          }),
          Figures(h, [
            [common.prices.price, price],
            [
              titles.Services,
              sales === null
                ? null
                : visit.sees("Services") && sales.services > 0
                  ? h.a
                      .attr("href", StaffRoute.Services.href({ search: { productId: id } }))
                      .children(format.number(sales.services))
                  : format.number(sales.services),
            ],
            [own.income, sales === null ? null : format.money(sales.income)],
            [own.stock, stock === null ? own.unlimited : format.number(stock)],
            [own.unpublishedChanges, waiting === 0 ? null : format.number(waiting)],
          ]),
          waiting > 0 &&
            Part(
              h,
              { title: own.unpublishedChanges },
              Waiting(
                h,
                words,
                texts,
                id,
                draft,
                Array.map(draft.changes, ({ part }) => part),
              ),
            ),
          Option.match(AsyncResult.value(h.queries.versions), {
            onNone: () => null,
            onSome: (versions) =>
              Array.isReadonlyArrayNonEmpty(versions)
                ? Timeline(
                    h,
                    words,
                    common.status[status],
                    // What was published on one day stays in its order, so the oldest comes first.
                    Array.map(
                      Array.reverse(Array.take(versions, mostEvents)),
                      (version): readonly [string, CalendarDate] => [said(version), format.dayOf(version.publishedAt)],
                    ),
                  )
                : null,
          }),
          Beside(
            h,
            [
              Part(
                h,
                { title: titles.Setup },
                Facts(h, [
                  [own.when, vocabulary.setup[product.setup]],
                  [
                    own.panel,
                    Match.valueTags(delivery, {
                      Staff: () => own.noPanel,
                      Feature: () => own.feature,
                      Account: ({ plan }) => moduleName(plan.name, naming),
                    }),
                  ],
                  [
                    own.serverGroup,
                    delivery._tag === "Account"
                      ? delivery.serverGroup === ""
                        ? own.anyServer
                        : delivery.serverGroup
                      : null,
                  ],
                  [
                    own.replacement,
                    Option.match(replacement, {
                      onNone: () => null,
                      onSome: (one) =>
                        h.a
                          .attr("href", StaffRoute.Product.href({ params: { id: one.id } }))
                          .children(words.translate(one.name)),
                    }),
                  ],
                  [
                    own.languages,
                    format.list(
                      Array.map(
                        Array.filter(Language.literals, (language) => (product.name[language] ?? "") !== ""),
                        (language) => endonyms[language],
                      ),
                    ),
                  ],
                  [
                    common.address,
                    Option.match(inStore(known), { onNone: () => null, onSome: (path) => h.code(path) }),
                  ],
                ]),
              ),
              Part(
                h,
                { title: own.versions },
                Loaded(h, words, h.queries.versions, (versions) =>
                  Array.isReadonlyArrayNonEmpty(versions)
                    ? Lines(
                        h,
                        own.versions,
                        Array.map(Array.take(versions, mostVersions), (version) => ({
                          key: `${version.number}`,
                          name: said(version),
                          about: Array.join(
                            Array.filter([version.admin, format.instant(version.publishedAt)], Predicate.isNotNull),
                            " · ",
                          ),
                        })),
                      )
                    : Empty(h, { text: own.noVersions }),
                ),
              ),
            ],
            sales !== null && Sales(h, words, texts, sales),
          ),
        );
      });
    },
  })
  .pipe(
    Component.provide([
      ...frameLayers,
      ListProducts.layer,
      ListProductVersions.layer,
      GetProductSales.layer,
      RetireProduct.layer,
      UndoProductDraft.layer,
      PostponeProductPart.layer,
    ]),
  );
