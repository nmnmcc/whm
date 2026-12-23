/** What all of a list comes to, in its last row. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { Money } from "#domain/Money";

import type { Wording } from "./Words.ts";

/** Amounts of several currencies stand beside each other, as nothing adds them up. */
export const Totals = <M>(
  h: Html.H<M>,
  { format, messages: { document } }: Pick<Wording, "format" | "messages">,
  /** How many columns the list has. */
  columns: number,
  amounts: Array.NonEmptyReadonlyArray<Money>,
  name: string = document.total,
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
            .children(
              ...Array.map(amounts, (amount) => h.span.key(amount.currency.code).children(format.money(amount))),
            ),
        ),
    ),
  );
