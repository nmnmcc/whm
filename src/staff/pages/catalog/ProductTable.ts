/** The list of products, or of add-ons, in an order that staff can change. */
import { Array, Option, Order as Ordering, pipe, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Order from "#components/Order";
import type { Nothing } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { sumAll } from "#domain/Amount";
import { ProductId } from "#domain/Ids";
import type { Currency, Money } from "#domain/Money";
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
export const cyclesOf = (rows: ReadonlyArray<ProductEntry>) =>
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

/** What a product costs in a cycle, in the currency that all of them are listed in. */
export const priceIn = (
  currencies: ReadonlyArray<Currency>,
  { prices }: Pick<ProductEntry, "prices">,
  cycle: PaidCycle,
): Option.Option<Money> =>
  pipe(
    Array.findFirst(prices, (price) => price.cycle === cycle),
    Option.flatMap(({ currency: code, price: amount }) =>
      Option.map(
        Array.findFirst(currencies, (one) => one.code === code),
        (currency) => ({ amount, currency }),
      ),
    ),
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

/** Some products, by their names. */
export const namesOf = (
  { format, translate }: Wording,
  products: ReadonlyArray<ProductEntry>,
  some: ReadonlyArray<ProductId>,
): string =>
  format.list(Array.flatMap(products, ({ id, name }) => (Array.contains(some, id) ? [translate(name)] : [])));

/** How many of the services that could have something do have it. */
export const shareOf = (
  { format }: Wording,
  { catalog: { options } }: StaffTexts,
  having: number,
  products: ReadonlyArray<ProductEntry>,
  some: ReadonlyArray<ProductId>,
): string => {
  const all = Array.reduce(products, 0, (sum, { id, services }) => sum + (Array.contains(some, id) ? services : 0));
  return Array.isReadonlyArrayEmpty(some)
    ? format.number(having)
    : options.shareOf(format.number(having), format.number(all));
};

interface Listed {
  /** Who reads it, and the currencies that prices are in. */
  readonly visit: Reader & { readonly site: { readonly currencies: ReadonlyArray<Currency> } };
  /** What each brings in, once that is known. */
  readonly incomes: ProductIncomes | null;
  /** Whether they are all there, so that they can be put in another order. */
  readonly isWhole: boolean;
  readonly empty: Nothing;
  /** The products that these are added to, if they are add-ons. */
  readonly hosts?: ReadonlyArray<ProductEntry>;
}

export const ProductTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  rows: ReadonlyArray<ProductEntry>,
  { empty, hosts, incomes, isWhole, visit }: Listed,
) => {
  const { catalog: common, titles } = texts;
  const own = common.products;
  const { cycle: cycles, payType, setup } = words.messages.vocabulary;
  const { format } = words;
  const all = Array.map(rows, ({ id }) => id);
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
        // What an add-on switches on is one name, and in this table there is room for it.
        isShort: hosts !== undefined,
        cell: (product) =>
          h.div.children(
            product.feature ?? (product.module === null ? own.noPanel : moduleName(product.module, words.naming)),
            h.div.class("faint small").children(setup[product.setup]),
          ),
      },
      ...(hosts === undefined
        ? []
        : [{ name: titles.Products, cell: ({ parents }: ProductEntry) => namesOf(words, hosts, parents) }]),
      ...Array.map(cyclesOf(rows), (cycle, index) => ({
        name: cycles[cycle],
        isNumber: true,
        cell: (product: ProductEntry) =>
          Option.match(priceIn(visit.site.currencies, product, cycle), {
            onNone: () => (product.payType === "free" && index === 0 ? payType.free : null),
            onSome: format.money,
          }),
      })),
      {
        name: titles.Services,
        isNumber: true,
        cell: ({ id, parents, services }) => {
          const count = hosts === undefined ? format.number(services) : shareOf(words, texts, services, hosts, parents);
          return services > 0 && visit.sees("Services")
            ? h.a.attr("href", StaffRoute.Services.href({ search: { productId: id } })).children(count)
            : count;
        },
      },
      ...(hosts === undefined
        ? [
            {
              name: own.stock,
              isNumber: true,
              cell: ({ stock }: ProductEntry) => (stock === null ? null : format.number(stock)),
            },
          ]
        : []),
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
