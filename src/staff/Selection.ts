/** Says that the link that led to a list has narrowed it down, such as to one customer, and leads to the whole of it. */
import { Array, Predicate } from "effect";
import type { Html } from "effect/ui/html";

import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const Selection = <M>(
  h: Html.H<M>,
  { sales: { selection } }: StaffTexts,
  by: ReadonlyArray<string | undefined>,
  whole: string,
) =>
  Array.some(by, Predicate.isNotUndefined) &&
  h.p.class("row notice").children(selection.text, h.a.attr("href", whole).children(selection.all));
