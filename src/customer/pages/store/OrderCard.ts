/** Domains that were chosen from what a search has found: what they come to, and the ways on with them. */
import { Array, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import type { Failure } from "#components/Failure";
import { Wrong } from "#components/Submission";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { KeptDomain } from "#domain/Cart";
import type { Currency } from "#domain/Money";

import { empty } from "../../Basket.ts";
import type { Line, Removal } from "./Lines.ts";
import { Due, OrderSum } from "./OrderSum.ts";
import { type Priced, problemOf } from "./Priced.ts";
import type { StoreTexts } from "./Shelf.ts";

export const OrderCard = <M>(
  h: Html.H<M>,
  words: Wording,
  store: StoreTexts,
  {
    currency,
    domains,
    isAwaited = false,
    linesOf,
    onRemove = null,
    onTaken,
    priced,
  }: {
    readonly currency: Currency;
    readonly domains: ReadonlyArray<KeptDomain>;
    /** Whether more of them may follow, so that nobody has asked yet what they cost. */
    readonly isAwaited?: boolean;
    readonly linesOf: (priced: Priced | null) => ReadonlyArray<Line>;
    readonly onRemove?: ((removal: Removal) => M) | null;
    readonly onTaken: (leadsTo: "cart" | "checkout") => M;
    readonly priced: AsyncResult.AsyncResult<Priced, Failure>;
  },
) => {
  const { bill, cart } = store;
  if (Array.isReadonlyArrayEmpty(domains)) {
    return h.section
      .class("order-sum")
      .attr("aria-label", bill.title)
      .children(
        h.h2(bill.title),
        Due(h, words, store, { currency, total: Amount.zero }, isAwaited),
        Button(h, { label: cart.checkOut, look: "main", isOff: true }),
      );
  }
  const known = isAwaited ? null : Option.getOrNull(AsyncResult.value(priced));
  const wrong = problemOf(words, { ...empty, domains }, priced);
  const isOff =
    isAwaited ||
    wrong !== null ||
    (known !== null && Array.some(known.quote.domains, ({ refusal }) => refusal !== null));
  return OrderSum(
    h,
    words,
    store,
    { quote: known?.quote ?? null, lines: linesOf(known), onRemove, isWaiting: isAwaited || priced.waiting },
    wrong !== null && Wrong(h, wrong),
    h.div
      .class("order-ways")
      .children(
        Button(h, { label: cart.checkOut, look: "main", isOff, onPress: onTaken("checkout") }),
        Button(h, { label: store.put, isOff, onPress: onTaken("cart") }),
      ),
  );
};
