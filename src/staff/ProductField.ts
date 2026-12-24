/**
 * The field with which staff take the words and the price of something that they write on an invoice from a product.
 */
import { Array, Function, Option, pipe, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Loaded } from "#components/Loaded";
import type { Wording } from "#components/Words";
import type { ProductOffer } from "#domain/Billables";
import type { Currency } from "#domain/Money";
import { CurrencyCode } from "#domain/Text";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "./Client.ts";

export class ListProductOffers extends UiHttpApi.QueryService<ListProductOffers>()("staff/ListProductOffers", {
  ...queries,
  group: "staffBilling",
  endpoint: "productOffers",
}) {}

const ProductOffers = Html.component({
  name: "ProductOffers",
  props: Schema.Struct({ currency: CurrencyCode }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { offers: { query: ListProductOffers, args: ({ props: { currency } }) => ({ query: { currency } }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ offers: p.queries.offers }),
});

/** What a form has of a product as long as nobody has changed it, and what it holds once the product is left out again. */
interface Kept<Whole> {
  readonly isTaken: (offer: ProductOffer) => boolean;
  readonly without: Whole;
}

/** `take` says what the form holds once a product was chosen. The field itself is empty again, unless the form is about one. */
export const ProductField = <M, Whole extends object>(
  h: Html.H<M>,
  { texts: { billing }, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Whole>,
  currency: Currency,
  take: (offer: ProductOffer) => Whole,
  { isTaken, without }: Kept<Whole> = { isTaken: Function.constFalse, without: form.whole.value },
) => {
  const { format, messages, translate } = words;
  return ProductOffers(h, {
    props: { currency: currency.code },
    view: ({ offers }) =>
      Loaded(h, words, offers, (found) => {
        const choices = Array.map(found, (offer) => ({ key: `${offer.id}.${offer.cycle}`, offer }));
        const taken = Array.findFirst(choices, ({ offer }) => isTaken(offer));
        return h.div(
          Array.isReadonlyArrayNonEmpty(choices) &&
            Fields.of(h, words, form).optionalSelect<string>(
              {
                path: "fromProduct",
                value: Option.match(taken, { onNone: () => null, onSome: ({ key }) => key }),
                set: (key) =>
                  pipe(
                    choices,
                    Array.findFirst((choice) => choice.key === key),
                    Option.match({ onNone: () => without, onSome: ({ offer }) => take(offer) }),
                  ),
              },
              {
                label: billing.billables.fromProduct,
                options: Array.map(choices, ({ key, offer: { cycle, name, price } }) => ({
                  value: key,
                  label: billing.billables.offer(
                    translate(name),
                    messages.vocabulary.cycle[cycle],
                    format.money({ amount: price, currency }),
                  ),
                })),
              },
            ),
        );
      }),
  });
};
