/** At which prices a product is had and what that brings in, and how many of it are new in each month. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Columns } from "#components/Chart";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { ProductSales } from "#domain/Products";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";

export class GetProductSales extends UiHttpApi.QueryService<GetProductSales>()("staff/GetProductSales", {
  ...queries,
  group: "catalog",
  endpoint: "productSales",
}) {}

export const Sales = <M>(
  h: Html.H<M>,
  words: Wording,
  { catalog: common, titles }: StaffTexts,
  { income, months, prices }: ProductSales,
) => {
  const { format, messages, today } = words;
  const own = common.products;
  return h.div.class("stack stack-l").children(
    Part(
      h,
      { title: own.pricesAndServices },
      Table(h, words, {
        rows: prices,
        empty: { text: own.noServices, add: null },
        key: ({ cycle, isListed, price }) => `${price.currency.code} ${cycle} ${price.amount} ${isListed}`,
        columns: [
          { name: common.prices.price, cell: ({ price }) => format.money(price) },
          { name: own.cycle, cell: ({ cycle }) => messages.vocabulary.cycle[cycle] },
          { name: own.source, cell: ({ isListed }) => (isListed ? own.priceList : own.agreed) },
          { name: titles.Services, isNumber: true, cell: ({ services }) => format.number(services) },
          { name: own.income, isNumber: true, cell: (line) => format.money(line.income) },
        ],
        sums: Array.isReadonlyArrayNonEmpty(prices)
          ? [{ label: own.income, value: format.money(income), isTotal: true }]
          : [],
      }),
    ),
    Array.some(months, ({ services }) => services > 0) &&
      Part(
        h,
        { title: own.begun },
        Columns(
          h,
          format.monthSpan({ from: months[0]?.month ?? today, until: today }),
          Array.map(months, ({ month, services }, index) => ({
            label: format.monthInShort(month),
            value: services,
            written: format.number(services),
            isHot: index === months.length - 1,
          })),
        ),
      ),
  );
};
