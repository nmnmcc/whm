/** The products of a section, side by side. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { foreign, Prose } from "#components/Prose";
import { Badge } from "#components/Show";
import type { Wording } from "#components/Words";
import type { Currency } from "#domain/Money";
import type { Offer, StoreGroup } from "#domain/Store";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "../../routes.ts";

export type StoreTexts = CustomerTexts["store"];

/** What something costs and how often, such as "€5.00 per month". */
export const priceOf = (
  { format }: Wording,
  { price: per }: StoreTexts,
  currency: Currency,
  { cycle, price }: Pick<Offer, "cycle" | "price">,
): string => per[cycle](format.money({ amount: price, currency }));

/** How long it is to be paid for, and how long it lasts, where that has an end. */
export const Limits = <M>(
  h: Html.H<M>,
  { format }: Wording,
  texts: StoreTexts,
  { periods, termDays }: Pick<StoreGroup["products"][number], "periods" | "termDays">,
) => [
  periods !== null &&
    h.p
      .key("periods")
      .class("faint small")
      .children(texts.payments(format.count(periods))),
  termDays !== null &&
    h.p
      .key("term")
      .class("faint small")
      .children(texts.endsAfter(format.count(termDays))),
];

export const Shelf = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  {
    currency,
    group: { products, slug: group },
    heading,
  }: {
    readonly currency: Currency;
    readonly group: Pick<StoreGroup, "products" | "slug">;
    /** Holds the name of a product, one level below that of the section. */
    readonly heading: (name: View.Content<M>) => View.Content<M>;
  },
) =>
  h.div.class("columns").children(
    ...Array.map(products, (product) => {
      const { description, id, isSoldOut, name, offers, slug } = product;
      const [first, ...others] = offers;
      const price = priceOf(words, texts, currency, first);
      const href = CustomerRoute.Product.href({ params: { group, product: slug } });
      return h.article
        .key(id)
        .class("card stack")
        .children(
          heading(h.a.attrs({ href, lang: foreign(words, name) }).children(name.text)),
          h.p(
            h.strong(Array.isReadonlyArrayEmpty(others) ? price : texts.from(price)),
            first.setupFee > 0 &&
              h.span
                .class("faint small")
                .children(` ${texts.setupFee(words.format.money({ amount: first.setupFee, currency }))}`),
          ),
          ...Limits(h, words, texts, product),
          description.text !== "" &&
            h.div.attr("lang", foreign(words, description)).children(Prose(h, description.text)),
          isSoldOut && h.p(Badge(h, "quiet", texts.soldOut)),
        );
    }),
  );
