/** What each period costs, with the period below. */
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import type { Money } from "#domain/Money";

export const Recurring = <M>(h: Html.H<M>, { format }: Wording, price: Money, period: string) =>
  h.div(format.money(price), h.div.class("faint small").children(period));
