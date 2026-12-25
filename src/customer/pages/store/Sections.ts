/** The sections of the store in a row, of which one is shown, or all of them. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { foreign } from "#components/Prose";
import { Views } from "#components/Views";
import type { Wording } from "#components/Words";
import type { Storefront } from "#domain/Store";
import type { Slug } from "#domain/Text";

import { CustomerRoute } from "../../routes.ts";
import type { StoreTexts } from "./Shelf.ts";

export const Sections = <M>(
  h: Html.H<M>,
  words: Wording,
  { all, category }: StoreTexts,
  groups: Storefront["groups"],
  /** The address of the one that is shown. */
  shown: Slug | null,
) =>
  groups.length > 1 &&
  Views(h, category, [
    { label: all, href: CustomerRoute.Store.href(), isCurrent: shown === null },
    ...Array.map(groups, ({ id, name, slug }) => ({
      key: id,
      label: name.text,
      lang: foreign(words, name),
      href: CustomerRoute.ProductGroup.href({ params: { group: slug } }),
      isCurrent: slug === shown,
    })),
  ]);
