/** The list of products, or of add-ons, in an order that staff can change. */
import { Array, Option, Order as Ordering, pipe, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Order from "#components/Order";
import type { Nothing } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { type Amount, sumAll } from "#domain/Amount";
import { ProductId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { PaidCycle } from "#domain/Prices";
import type { ProductEntry, ProductIncomes } from "#domain/Products";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import type { Reader } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { ProductState } from "./Parts.ts";

export class ArrangeProducts extends UiHttpApi.CommandService<ArrangeProducts>()("staff/ArrangeProducts", {
  ...commands,
  group: "catalog",
  endpoint: "arrangeProducts",
}) {}
export class GetProductIncomes extends UiHttpApi.QueryService<GetProductIncomes>()("staff/GetProductIncomes", {
  ...queries,
  group: "catalog",
  endpoint: "productIncomes",
}) {}

const ProductOrder = Order.make(
  "ProductOrder",
  { id: ProductId, about: Schema.Null },
  { command: ArrangeProducts, args: (payload) => ({ payload }) },
);

/** As many cycles have a column. */
const mostCycles = 2;

/** The cycles for which most of the products have a price, from the shortest on. */
const cyclesOf = (rows: ReadonlyArray<ProductEntry>) =>
  pipe(
    PaidCycle.literals,
    Array.map((cycle, place) => ({
      cycle,
      place,
      products: Array.filter(rows, ({ prices }) => Array.some(prices, (price) => price.cycle === cycle)).length,
    })),
    Array.filter(({ products }) => products > 0),
    Array.sortWith(({ products }) => -products, Ordering.Number),
    Array.take(mostCycles),
    Array.sortWith(({ place }) => place, Ordering.Number),
    Array.map(({ cycle }) => cycle),
  );

/** What some of the products bring in together. */
export const incomeOf = (
  { income, products }: ProductIncomes,
  some: ReadonlyArray<{ readonly id: ProductId }>,
): ProductIncomes["income"] => ({
  ...income,
  amount: sumAll(
    Array.map(
      Array.filter(products, ({ id }) => Array.some(some, (one) => one.id === id)),
      (product) => product.income.amount,
    ),
  ),
});

interface Listed {
  /** Who reads it, and the currencies that prices are in. */
  readonly visit: Reader & { readonly site: { readonly currencies: ReadonlyArray<Currency> } };
  /** What each brings in, once that is known. */
  readonly incomes: ProductIncomes | null;
  /** Whether they are all there, so that they can be put in another order. */
  readonly isWhole: boolean;
  readonly empty: Nothing;
}

export const ProductTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  rows: ReadonlyArray<ProductEntry>,
  { empty, incomes, isWhole, visit }: Listed,
) => {
  const { catalog: common, titles } = texts;
  const own = common.products;
  const { cycle: cycles, payType, setup } = words.messages.vocabulary;
  const { format } = words;
  const all = Array.map(rows, ({ id }) => id);
  const priceIn = (code: string, amount: Amount) =>
    pipe(
      Array.findFirst(visit.site.currencies, (one) => one.code === code),
      Option.match({ onNone: () => null, onSome: (currency) => format.money({ amount, currency }) }),
    );
  return Table(h, words, {
    rows,
    key: ({ id }) => id,
    empty,
    columns: [
      {
        name: common.name,
        cell: ({ id, name }) =>
          h.a.attr("href", StaffRoute.Product.href({ params: { id } })).children(words.translate(name)),
      },
      { name: common.state, isShort: true, cell: (product) => ProductState(h, texts, product) },
      {
        name: own.setup,
        cell: (product) =>
          h.div.children(
            product.module === null ? own.noPanel : moduleName(product.module, words.naming),
            h.div.class("faint small").children(setup[product.setup]),
          ),
      },
      ...Array.map(cyclesOf(rows), (cycle, index) => ({
        name: cycles[cycle],
        isNumber: true,
        cell: ({ payType: way, prices }: ProductEntry) =>
          pipe(
            Array.findFirst(prices, (price) => price.cycle === cycle),
            Option.match({
              onNone: () => (way === "free" && index === 0 ? payType.free : null),
              onSome: ({ currency, price }) => priceIn(currency, price),
            }),
          ),
      })),
      {
        name: titles.Services,
        isNumber: true,
        cell: ({ id, services }) =>
          services > 0 && visit.sees("Services")
            ? h.a
                .attr("href", StaffRoute.Services.href({ search: { productId: id } }))
                .children(format.number(services))
            : format.number(services),
      },
      { name: own.stock, isNumber: true, cell: ({ stock }) => (stock === null ? null : format.number(stock)) },
      ...(incomes === null
        ? []
        : [
            {
              name: own.income,
              isNumber: true,
              cell: (product: ProductEntry) => format.money(incomeOf(incomes, [product])),
            },
          ]),
      ...(isWhole
        ? [
            {
              name: words.messages.common.places.name,
              cell: ({ id, name }: ProductEntry) =>
                ProductOrder(h, { key: id, props: { id, about: null, all, label: words.translate(name) } }),
            },
          ]
        : []),
    ],
  });
};
