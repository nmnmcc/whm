/** The products of a section, side by side. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Record } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { foreign, Prose } from "#components/Prose";
import { Badge } from "#components/Show";
import type { Wording } from "#components/Words";
import type { Currency } from "#domain/Money";
import type { Offer, StoreGroup, StoreProduct } from "#domain/Store";
import type { Found } from "#domain/Translated";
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

type Traits = StoreProduct["traits"];

/** How much something has of a trait, or whether it has it at all. The signs are read out as words. */
const Had = <M>(h: Html.H<M>, words: Wording, texts: StoreTexts, had: Option.Option<Traits[number]["value"]>) => {
  const sign = (drawn: View.Content<M>, said: string) => h.dd(drawn, h.span.class("hidden").children(said));
  return Option.match(had, {
    onNone: () => sign(h.span.attr("aria-hidden", "true").children("–"), texts.without),
    onSome: (value) =>
      value === null
        ? sign(Icon(h, "check"), texts.included)
        : h.dd.attr("lang", foreign(words, value)).children(value.text),
  });
};

/** What something has, line by line. */
const TraitLines = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  lines: ReadonlyArray<{ readonly name: Found; readonly had: Option.Option<Traits[number]["value"]> }>,
) =>
  Array.isReadonlyArrayNonEmpty(lines) &&
  h.dl
    .class("traits")
    .children(
      ...Array.map(lines, ({ had, name }, index) =>
        h.div
          .key(`${index}`)
          .children(h.dt.attr("lang", foreign(words, name)).children(name.text), Had(h, words, texts, had)),
      ),
    );

/** What there is to know of a product before one configures it. */
export const Described = <M>(h: Html.H<M>, words: Wording, texts: StoreTexts, product: StoreProduct) =>
  h.div.class("stack").children(
    product.description.text !== "" &&
      h.div.attr("lang", foreign(words, product.description)).children(Prose(h, product.description.text)),
    ...Limits(h, words, texts, product),
    TraitLines(
      h,
      words,
      texts,
      Array.map(product.traits, ({ name, value }) => ({ name, had: Option.some(value) })),
    ),
  );

/**
 * The products of a section beside each other. Each has the same lines in the same order, so that what they have is
 * compared by looking along them, and on a narrow screen one below the other.
 */
export const Shelf = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  {
    currency,
    group,
    heading,
  }: {
    readonly currency: Currency;
    readonly group: StoreGroup;
    /** Holds the name of a product, one level below that of the section. */
    readonly heading: (name: View.Content<M>) => View.Content<M>;
  },
) => {
  const { products, recommendation, slug: section, traits } = group;
  return h.div
    .class("plans")
    .style({ "--plans": `${products.length}`, "--traits": `${traits.length}` })
    .children(
      ...Array.map(products, (product) => {
        const { description, id, isSoldOut, name, offers, slug, traits: own } = product;
        const [first, ...others] = offers;
        const price = priceOf(words, texts, currency, first);
        const isRecommended = recommendation?.productId === id;
        return h.article
          .key(id)
          .class("card plan", isRecommended && "plan-recommended")
          .children(
            h.div
              .class("row")
              .children(
                heading(h.span.attr("lang", foreign(words, name)).children(name.text)),
                isRecommended && Badge(h, "good", recommendation.text?.text ?? texts.recommended),
              ),
            h.div
              .attr("lang", foreign(words, description))
              .children(description.text !== "" && Prose(h, description.text)),
            h.div.children(
              h.p.class("plan-price").children(Array.isReadonlyArrayEmpty(others) ? price : texts.from(price)),
              first.setupFee > 0 &&
                h.p
                  .class("faint small")
                  .children(texts.setupFee(words.format.money({ amount: first.setupFee, currency }))),
              ...Limits(h, words, texts, product),
            ),
            isSoldOut
              ? h.p(Badge(h, "quiet", texts.soldOut))
              : h.p(
                  LinkButton(h, {
                    label: texts.choose(name.text),
                    href: CustomerRoute.Product.href({ params: { group: section, product: slug } }),
                  }),
                ),
            TraitLines(
              h,
              words,
              texts,
              Array.map(traits, ({ id: trait, name: called }) => ({ name: called, had: Record.get(own, trait) })),
            ),
          );
      }),
    );
};
