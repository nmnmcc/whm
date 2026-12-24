/** The list of products, or of add-ons, in an order that staff can change. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Nothing } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { ProductId } from "#domain/Ids";
import type { ProductEntry } from "#domain/Products";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import * as Order from "./Order.ts";
import { ProductState } from "./Parts.ts";

export class ArrangeProducts extends UiHttpApi.CommandService<ArrangeProducts>()("staff/ArrangeProducts", {
  ...commands,
  group: "catalog",
  endpoint: "arrangeProducts",
}) {}

const ProductOrder = Order.make("ProductOrder", ProductId, ArrangeProducts);

interface Listed {
  /** Whether the reader may see the services of a product. */
  readonly seesServices: boolean;
  readonly empty: Nothing;
}

export const ProductTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  rows: ReadonlyArray<ProductEntry>,
  { empty, seesServices }: Listed,
) => {
  const { catalog: common, titles } = texts;
  const own = common.products;
  const { payType } = words.messages.vocabulary;
  const { number } = words.format;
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
      { name: common.state, cell: (product) => ProductState(h, texts, product) },
      { name: own.payType, cell: (product) => payType[product.payType] },
      { name: own.panel, cell: ({ module }) => (module === null ? "" : moduleName(module, words.naming)) },
      { name: own.stock, isNumber: true, cell: ({ stock }) => (stock === null ? own.unlimited : number(stock)) },
      {
        name: titles.Services,
        isNumber: true,
        cell: ({ id, services }) =>
          services > 0 && seesServices
            ? h.a.attr("href", StaffRoute.Services.href({ search: { productId: id } })).children(number(services))
            : number(services),
      },
      {
        name: common.order.name,
        cell: ({ id, name }) => ProductOrder(h, { key: id, props: { id, all, label: words.translate(name) } }),
      },
    ],
  });
};
