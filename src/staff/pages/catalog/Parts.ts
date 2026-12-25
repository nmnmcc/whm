/** What the pages of the catalogue have in common. */
import { Array, pipe, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import { type Mood, Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { SomeExtensions } from "#domain/Extensions";
import type { ProductGroupEntry } from "#domain/ProductGroups";
import type { ProductEntry, Shelf } from "#domain/Products";
import { slugOf } from "#domain/Text";
import type { InEach } from "#domain/Translated";
import { isSold, type ProductStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";

export class GetProduct extends UiHttpApi.QueryService<GetProduct>()("staff/GetProduct", {
  ...queries,
  group: "catalog",
  endpoint: "product",
}) {}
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
export class GetProductGroup extends UiHttpApi.QueryService<GetProductGroup>()("staff/GetProductGroup", {
  ...queries,
  group: "catalog",
  endpoint: "group",
}) {}
export class GetProductMatches extends UiHttpApi.QueryService<GetProductMatches>()("staff/GetProductMatches", {
  ...queries,
  group: "catalog",
  endpoint: "productMatches",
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
export class SellExtensions extends UiHttpApi.CommandService<SellExtensions>()("staff/SellExtensions", {
  ...commands,
  group: "catalog",
  endpoint: "changeExtensions",
}) {}
/** Takes extensions off sale, or puts them on sale again. */
export const SellButton = Action.make(
  "SellButton",
  Schema.Struct({ extensions: SomeExtensions, isOnSale: Schema.Boolean }),
  { command: SellExtensions, args: (payload) => ({ payload }) },
);
/** What is known of the costs of extensions, and from whom. */
export class GetCostState extends UiHttpApi.QueryService<GetCostState>()("staff/GetCostState", {
  ...queries,
  group: "catalog",
  endpoint: "costState",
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
  readonly groups: ReadonlyArray<ProductGroupEntry>;
  readonly products: ReadonlyArray<ProductEntry>;
}

/** The products of each group, and the add-ons after them. Where there are none is left out. */
export const filledShelves = ({ groups, products }: Shelves, { translate }: Wording, { titles }: StaffTexts) =>
  pipe(
    [...Array.map(groups, ({ id, name }) => ({ id, name: translate(name) })), { id: undefined, name: titles.Addons }],
    Array.map(({ id, name }) => ({ name, products: Array.filter(products, ({ place }) => place?.groupId === id) })),
    Array.filter((shelf) => shelf.products.length > 0),
  );

const moods = {
  draft: "warn",
  listed: "good",
  unlisted: "quiet",
  retired: "quiet",
} as const satisfies Record<ProductStatus, Mood>;

/** Whether a product can be ordered, and by whom. */
export const ProductState = <M>(
  h: Html.H<M>,
  { catalog: texts }: StaffTexts,
  { status, stock }: Pick<ProductEntry, "status" | "stock">,
) => (stock === 0 && isSold(status) ? Status(h, "bad", texts.soldOut) : Status(h, moods[status], texts.status[status]));

/** A choice of products, which stand below their groups as in the store. */
export const ProductChecks = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  fields: Fields<M, Whole>,
  cell: Form.Cell<ReadonlyArray<string>, Whole>,
  shelves: Shelves,
  { hint, label: legend }: { readonly label: string; readonly hint?: string },
) => {
  // What is not sold any more is no choice, but one that was made before can be taken back.
  const products = Array.filter(
    shelves.products,
    ({ id, status }) => status !== "retired" || Array.contains(cell.value, id),
  );
  return h.fieldset.class("field").children(
    h.legend(legend),
    hint !== undefined && h.p.class("field-hint").children(hint),
    h.div.class("columns").children(
      ...Array.map(filledShelves({ ...shelves, products }, words, texts), ({ name: label, products: own }) =>
        fields.checks(cell, {
          label,
          options: Array.map(own, ({ id, name }) => ({ value: id, label: words.translate(name) })),
        }),
      ),
    ),
  );
};

/** A group of the store that does not exist yet, with a name that nobody has given yet. */
export const newGroup = { _tag: "NewGroup", name: {} } as const;

/** Where new products are sold unless somebody says otherwise: in the first group, if there is one. */
export const newShelf = (groups: ReadonlyArray<ProductGroupEntry>): typeof Shelf.Encoded =>
  Array.isReadonlyArrayNonEmpty(groups) ? { _tag: "Group", id: groups[0].id } : newGroup;

/** Where new products are sold: in one of the groups of the store, or in a new one with its name. */
export const ShelfFields = <M, Whole extends object>(
  fields: Fields<M, Whole>,
  { path, set, value }: Form.Cell<typeof Shelf.Encoded, Whole>,
  groups: ReadonlyArray<ProductGroupEntry>,
  { translate }: Wording,
  { catalog: { products: own } }: StaffTexts,
) =>
  [
    Array.isReadonlyArrayNonEmpty(groups) &&
      fields.select(
        {
          path,
          value: value._tag === "NewGroup" ? "new" : value.id,
          set: (id) => set(id === "new" ? newGroup : { _tag: "Group", id }),
        },
        {
          label: own.group,
          options: [
            ...Array.map(groups, ({ id, name }) => ({ value: id, label: translate(name) })),
            { value: "new", label: own.newGroup },
          ],
        },
      ),
    value._tag === "NewGroup" &&
      fields.translated(
        { path: `${path}.name`, value: value.name, set: (name) => set({ ...value, name }) },
        { label: own.groupName },
      ),
  ] as const;

/** The address of a page in the store. It follows the name until someone changes it. */
export const followingSlug = (
  slug: string,
  { from, to }: { readonly from: InEach<string>; readonly to: InEach<string> },
  { house }: Wording,
): string => (slug === slugOf(from[house] ?? "") ? slugOf(to[house] ?? "") : slug);
