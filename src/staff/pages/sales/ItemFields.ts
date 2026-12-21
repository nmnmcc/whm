/** What a service is: one of the products, or something else in the words of the staff. */
import { Array } from "effect";

import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { Item, ServicePlaces } from "#domain/Services";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Written = typeof Item.Encoded;

export const ItemFields = <M, Whole extends object>(
  words: Wording,
  { catalog, sales, titles }: StaffTexts,
  fields: Fields<M, Whole>,
  { path, set, value }: Form.Cell<Written, Whole>,
  products: ServicePlaces["products"],
) => {
  const blank: Written = { _tag: "Custom", custom: { name: {}, taxable: true } };
  const chosen = fields.optionalSelect<string>(
    {
      path: `${path}.productId`,
      value: value._tag === "Product" ? value.productId : null,
      set: (productId) => set(productId === null ? blank : { _tag: "Product", productId }),
    },
    {
      label: titles.Product,
      none: sales.service.noProduct,
      options: Array.map(products, ({ id, name }) => ({ value: id, label: words.translate(name) })),
    },
  );
  if (value._tag === "Product") return [chosen];
  const { custom } = value;
  const write = (next: Partial<typeof custom>) => set({ _tag: "Custom", custom: { ...custom, ...next } });
  return [
    chosen,
    fields.translated(
      { path: `${path}.custom.name`, value: custom.name, set: (name) => write({ name }) },
      { label: catalog.name },
    ),
    fields.checkbox(
      { path: `${path}.custom.taxable`, value: custom.taxable, set: (taxable) => write({ taxable }) },
      { label: catalog.taxable, hint: catalog.taxableHint },
    ),
  ];
};
