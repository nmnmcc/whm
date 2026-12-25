/** What all of a list comes to, in its last row. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { Money } from "#domain/Money";

import type { Wording } from "./Words.ts";

/** Several of them stand beside each other, such as amounts of several currencies, which nothing adds up. */
export const TotalRow = <M>(
  h: Html.H<M>,
  /** How many columns the list has. */
  columns: number,
  name: string,
  totals: Array.NonEmptyReadonlyArray<string>,
) =>
  h.tfoot(
    h.tr.class("totals").children(
      h.th.attrs({ scope: "row", colspan: "2" }).children(name),
      h.td
        .class("number")
        .attr("colspan", `${columns - 2}`)
        .children(
          h.span
            .class("totals-amounts")
            .children(...Array.map(totals, (total, index) => h.span.key(`${index}`).children(total))),
        ),
    ),
  );

/** The same for amounts. */
export const Totals = <M>(
  h: Html.H<M>,
  { format, messages: { document } }: Pick<Wording, "format" | "messages">,
  columns: number,
  amounts: Array.NonEmptyReadonlyArray<Money>,
  name: string = document.total,
) => TotalRow(h, columns, name, Array.map(amounts, format.money));
