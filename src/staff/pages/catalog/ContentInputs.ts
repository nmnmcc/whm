/** What customers read of a product, and where it stands in the store. */
import { Array, Option, pipe, Record } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { TraitId } from "#domain/Ids";
import type { ProductView } from "#domain/Products";
import { noSearchTexts } from "#domain/SearchTexts";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { searchFields } from "../../SearchFields.ts";
import type { Marks, Values } from "./Drafts.ts";
import type { Shelves } from "./Parts.ts";

export const ContentInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { catalog: common }: StaffTexts,
  form: Fields.Parts<Values>,
  product: ProductView,
  { groups }: Pick<Shelves, "groups">,
  marks: Marks<M>,
) => {
  const fields = Fields.of(h, words, form);
  const own = common.products;
  const { whole } = form;
  const { place } = whole.value;

  /** What a product has of all that its group compares. */
  const traitsIn = (chosen: NonNullable<Values["place"]>) => {
    const cellOf = (id: TraitId) => ({
      path: `place.traits.${id}`,
      value: chosen.traits[id] ?? null,
      set: (had: (typeof chosen.traits)[string] | null): Values => ({
        ...whole.value,
        place: {
          ...chosen,
          traits: had === null ? Record.remove(chosen.traits, id) : Record.set(chosen.traits, id, had),
        },
      }),
    });
    return pipe(
      groups,
      Array.findFirst(({ id }) => id === chosen.groupId),
      Option.map(({ id: edit, traits }) =>
        fields.group(
          "place.traits",
          { label: own.traits },
          Array.isReadonlyArrayEmpty(traits) && h.p.class("group-hint").children(own.notCompared),
          ...Array.map(traits, ({ id, name }) =>
            h.div
              .key(id)
              .children(
                fields.switched(cellOf(id), { label: words.translate(name), start: {} }, (had) =>
                  fields.translated(had, { label: own.traitValue }),
                ),
              ),
          ),
          h.p(h.a.attr("href", StaffRoute.ProductGroups.href({ search: { edit } })).children(own.toTraits)),
        ),
      ),
      Option.getOrNull,
    );
  };

  const { path, set, value } = fields.cell("searchTexts");
  const wholeTexts: Parameters<typeof searchFields<M, Values>>[2] = {
    path,
    value,
    set: (texts = noSearchTexts) => set(texts),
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
            // Each group compares its products by something else.
            set: (groupId) => ({
              ...whole.value,
              place: { ...place, groupId, traits: product.place?.groupId === groupId ? product.place.traits : {} },
            }),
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
    place !== null && traitsIn(place),
    place !== null && searchFields(fields, common, wholeTexts),
    marks(["searchTexts"]),
  ] as const;
};
