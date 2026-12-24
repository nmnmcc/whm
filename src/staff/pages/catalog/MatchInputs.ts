/** What goes with a product: those that it can be changed to, what can be had with it, and its options. */
import { Array, Result } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Empty } from "#components/Show";
import type { Wording } from "#components/Words";
import type { OptionGroupEntry } from "#domain/Options";
import type { ProductEntry, ProductView } from "#domain/Products";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import type { Marks, Values } from "./Drafts.ts";
import { ProductChecks, type Shelves } from "./Parts.ts";

export const MatchInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  product: ProductView,
  { groups, optionGroups, products }: Shelves & { readonly optionGroups: ReadonlyArray<OptionGroupEntry> },
  marks: Marks<M>,
) => {
  const fields = Fields.of(h, words, form);
  const { catalog: common, titles } = texts;
  const own = common.products;
  const { delivery, place, upgrades } = form.whole.value;
  const rest = Array.filter(products, ({ id }) => id !== product.id);
  const [inStore, addons] = Array.partition(rest, (other) =>
    other.place === null ? Result.fail(other) : Result.succeed(other),
  );
  const isAlike = ({ feature, module }: ProductEntry) =>
    (feature !== null) === (delivery._tag === "Feature") &&
    module === (delivery._tag === "Account" ? delivery.plan.name : null);
  // What is chosen already stays in sight, so that it can be taken out.
  const exchanges = Array.filter(
    place === null ? addons : inStore,
    (other) => isAlike(other) || Array.contains(upgrades, other.id),
  );
  const some = (part: "addons" | "parents" | "upgrades", label: string, among: ReadonlyArray<ProductEntry>) =>
    Array.isReadonlyArrayNonEmpty(among) &&
    ProductChecks(h, words, texts, fields, fields.cell(part), { groups, products: among }, { label });

  return Array.isReadonlyArrayEmpty(rest) && Array.isReadonlyArrayEmpty(optionGroups)
    ? ([Empty(h, { text: own.none })] as const)
    : ([
        some("upgrades", own.upgrades, exchanges),
        place === null ? some("parents", common.forProducts, inStore) : some("addons", own.addons, rest),
        Array.isReadonlyArrayNonEmpty(optionGroups) &&
          fields.checks(fields.cell("optionGroups"), {
            label: titles.OptionGroups,
            options: Array.map(optionGroups, ({ id, name }) => ({ value: id, label: words.translate(name) })),
          }),
        marks(["upgrades", "addons", "parents", "optionGroups"]),
      ] as const);
};
