/** What lists tell of a service: how much space it uses, and what it costs. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import type { OwnServiceEntry, Space } from "#domain/Services";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { usedOf } from "../services/Used.ts";

/** Nothing if its panel does not tell. */
export const spaceIn = (words: Wording, texts: CustomerTexts, space: Space | null): string | null =>
  space === null ? null : usedOf(words, texts, space.usedMegabytes, space.limitMegabytes);

/** What it costs in each cycle, or what it did if it was paid for only once. */
export const Prices = <M>(
  h: Html.H<M>,
  { format, messages: { vocabulary } }: Wording,
  { store }: CustomerTexts,
  { cycle, paidOnce, prices }: Pick<OwnServiceEntry, "cycle" | "paidOnce" | "prices">,
) =>
  h.div(
    ...Array.map(prices, ({ cycle: each, price }) => h.div.key(each).children(store.price[each](format.money(price)))),
    Array.isReadonlyArrayEmpty(prices) &&
      (paidOnce !== null ? format.money(paidOnce) : cycle !== "free" && vocabulary.cycle[cycle]),
  );
