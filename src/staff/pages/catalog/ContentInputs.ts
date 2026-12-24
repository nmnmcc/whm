/** What customers read of a product, and where it stands in the store. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { ProductId } from "#domain/Ids";
import type { ProductGroupView } from "#domain/ProductGroups";
import type { ProductView } from "#domain/Products";
import { noSearchTexts } from "#domain/SearchTexts";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { searchFields } from "../../SearchFields.ts";
import { Held, heldBy, traitName } from "./Compared.ts";
import type { Marks, Values } from "./Drafts.ts";
import type { Shelves } from "./Parts.ts";

/** How much a product has of what its group is compared by, as the table of the group says. */
const Specifications = <M>(h: Html.H<M>, words: Wording, texts: StaffTexts, group: ProductGroupView, id: ProductId) => {
  const { groups, products } = texts.catalog;
  return Part(
    h,
    {
      title: products.traits,
      more: h.a.attr("href", StaffRoute.ProductGroup.href({ params: { id: group.id } })).children(products.toTraits),
    },
    Table(h, words, {
      rows: group.traits,
      key: (trait) => trait.id,
      empty: { text: products.notCompared, add: null },
      columns: [
        { name: groups.trait, cell: (trait) => traitName(words, trait) },
        {
          name: groups.amount,
          cell: ({ measure, values }) => {
            const most = heldBy(group, id, measure);
            if (measure !== null && most !== undefined) return Held(h, words, texts, measure, most);
            const value = values[id];
            return value === undefined ? "–" : words.translate(value) || groups.included;
          },
        },
      ],
    }),
  );
};

export const ContentInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  product: ProductView,
  { group, groups }: Pick<Shelves, "groups"> & { readonly group: ProductGroupView | null },
  marks: Marks<M>,
) => {
  const { catalog: common } = texts;
  const fields = Fields.of(h, words, form);
  const own = common.products;
  const { whole } = form;
  const { place } = whole.value;

  const { path, set, value } = fields.cell("searchTexts");
  const wholeTexts: Parameters<typeof searchFields<M, Values>>[2] = {
    path,
    value,
    set: (next = noSearchTexts) => set(next),
  };

  return [
    fields.group(
      "texts",
      { label: own.texts },
      fields.translated(fields.cell("name"), { label: common.name }),
      fields.translated(fields.cell("description"), { label: common.description, rows: 4 }),
      marks(["name", "description"]),
    ),
    place !== null &&
      fields.group(
        "page",
        { label: own.place },
        fields.select(
          {
            path: "place.groupId",
            value: place.groupId,
            set: (groupId) => ({ ...whole.value, place: { ...place, groupId } }),
          },
          {
            label: own.group,
            options: Array.map(groups, ({ id, name }) => ({ value: id, label: words.translate(name) })),
          },
        ),
        fields.text(
          { path: "place.slug", value: place.slug, set: (slug) => ({ ...whole.value, place: { ...place, slug } }) },
          { label: common.address },
        ),
        marks(["place"]),
      ),
    group !== null && Specifications(h, words, texts, group, product.id),
    place !== null && searchFields(fields, common, wholeTexts),
    marks(["searchTexts"]),
  ] as const;
};
