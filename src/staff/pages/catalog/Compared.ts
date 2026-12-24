/** What products are compared by, and what the package of a product says of it. */
import { Struct } from "effect";
import type { Html } from "effect/ui/html";

import { Tag } from "#components/Show";
import type { Wording } from "#components/Words";
import type { ProductId } from "#domain/Ids";
import type { Measure } from "#domain/Packages";
import type { ProductGroupView } from "#domain/ProductGroups";
import type { InEach } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { limitText } from "#localization/Measures";

/** The name of something that is compared, or the usual one of what a package limits. */
export const traitName = (
  { messages, translate }: Wording,
  { measure, name }: { readonly measure: Measure | null; readonly name: InEach<string> },
): string =>
  measure !== null && Struct.keys(name).length === 0 ? messages.vocabulary.metric[measure] : translate(name);

/** What the package of a product holds of a measure. Nothing if there is no package, or its server has not told yet. */
export const heldBy = (
  { packages }: Pick<ProductGroupView, "packages">,
  id: ProductId,
  measure: Measure | null,
): number | null | undefined => (measure === null ? undefined : packages[id]?.[measure]);

/** How much a package holds, and that it is the package that says so. */
export const Held = <M>(h: Html.H<M>, words: Wording, { catalog }: StaffTexts, measure: Measure, most: number | null) =>
  h.div
    .class("row")
    .children(most === 0 ? "–" : limitText(words, measure, most), Tag(h, null, catalog.packages.package));
