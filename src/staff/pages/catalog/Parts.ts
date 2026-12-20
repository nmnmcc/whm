/** What the pages of the catalogue have in common. */
import { Array, pipe } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import { Badge } from "#components/Show";
import type { Wording } from "#components/Words";
import type { ProductGroupView } from "#domain/ProductGroups";
import type { ProductEntry } from "#domain/Products";
import { slugOf } from "#domain/Text";
import type { InEach } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";

export class ListProducts extends UiHttpApi.QueryService<ListProducts>()("staff/ListProducts", {
  ...queries,
  group: "catalog",
  endpoint: "products",
}) {}
export class ListProductGroups extends UiHttpApi.QueryService<ListProductGroups>()("staff/ListProductGroups", {
  ...queries,
  group: "catalog",
  endpoint: "groups",
}) {}
export class ListAddons extends UiHttpApi.QueryService<ListAddons>()("staff/ListAddons", {
  ...queries,
  group: "catalog",
  endpoint: "addons",
}) {}
export class ListOptionGroups extends UiHttpApi.QueryService<ListOptionGroups>()("staff/ListOptionGroups", {
  ...queries,
  group: "catalog",
  endpoint: "optionGroups",
}) {}
export class ListExtensions extends UiHttpApi.QueryService<ListExtensions>()("staff/ListExtensions", {
  ...queries,
  group: "catalog",
  endpoint: "extensions",
}) {}
export class ListCurrencies extends UiHttpApi.QueryService<ListCurrencies>()("staff/ListCurrencies", {
  ...queries,
  group: "setup",
  endpoint: "currencies",
}) {}
export class GetCatalogChoices extends UiHttpApi.QueryService<GetCatalogChoices>()("staff/GetCatalogChoices", {
  ...queries,
  group: "catalog",
  endpoint: "choices",
}) {}

/** The products with the groups that they stand in, as both are listed. */
export interface Shelves {
  readonly groups: ReadonlyArray<ProductGroupView>;
  readonly products: ReadonlyArray<ProductEntry>;
}

/** The products of each group, without the groups that have none. */
const filledShelves = ({ groups, products }: Shelves) =>
  pipe(
    groups,
    Array.map((group) => ({ group, products: Array.filter(products, ({ groupId }) => groupId === group.id) })),
    Array.filter((shelf) => shelf.products.length > 0),
  );

/** Whether a product can be ordered, and by whom. */
export const ProductState = <M>(
  h: Html.H<M>,
  { catalog: texts }: StaffTexts,
  { hidden, retired, stock }: Pick<ProductEntry, "hidden" | "retired" | "stock">,
) =>
  retired
    ? Badge(h, "quiet", texts.retired)
    : stock === 0
      ? Badge(h, "bad", texts.soldOut)
      : hidden
        ? Badge(h, "warn", texts.hidden)
        : Badge(h, "good", texts.onSale);

/** A choice of products, which stand below their groups as in the store. */
export const ProductChecks = <M, Whole extends object>(
  h: Html.H<M>,
  { translate }: Wording,
  fields: Fields<M, Whole>,
  cell: Form.Cell<ReadonlyArray<string>, Whole>,
  shelves: Shelves,
  { hint, label }: { readonly label: string; readonly hint?: string },
) => {
  // What is not sold any more is no choice, but one that was made before can be taken back.
  const products = Array.filter(shelves.products, ({ id, retired }) => !retired || Array.contains(cell.value, id));
  return h.fieldset.class("field").children(
    h.legend(label),
    hint !== undefined && h.p.class("field-hint").children(hint),
    h.div.class("columns").children(
      ...Array.map(filledShelves({ ...shelves, products }), ({ group, products: own }) =>
        fields.checks(cell, {
          label: translate(group.name),
          options: Array.map(own, ({ id, name }) => ({ value: id, label: translate(name) })),
        }),
      ),
    ),
  );
};

/** The name of something that has a page in the store. The address of the page follows it until someone changes that. */
export const followedName = <Whole extends { readonly name: InEach<string>; readonly slug: string }>(
  { path, value }: Form.Cell<InEach<string>, Whole>,
  whole: Whole,
  { house }: Wording,
): Form.Cell<InEach<string>, Whole> => ({
  path,
  value,
  set: (name) => ({
    ...whole,
    name,
    slug: whole.slug === slugOf(value[house] ?? "") ? slugOf(name[house] ?? "") : whole.slug,
  }),
});
