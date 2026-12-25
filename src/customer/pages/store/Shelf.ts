/** What the store says of a product, alone and beside the others of its section. */
import { Array, Option, Record } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Icon } from "#components/Icon";
import { foreign, Prose } from "#components/Prose";
import { Status } from "#components/Show";
import type { Wording } from "#components/Words";
import type { Currency } from "#domain/Money";
import type { Offer, StoreExtra, StoreGroup, StoreProduct } from "#domain/Store";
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

/** A sign that is read out as a word. */
const Sign = <M>(h: Html.H<M>, drawn: View.Content<M>, said: string) =>
  h.span.class("sign").children(drawn, h.span.class("unseen").children(said));

const Lacking = <M>(h: Html.H<M>, { without }: StoreTexts) =>
  Sign(h, h.span.attr("aria-hidden", "true").children("–"), without);

/** How much something has of a trait, or whether it has it at all. */
const Had = <M>(h: Html.H<M>, words: Wording, texts: StoreTexts, had: Option.Option<Traits[number]["value"]>) =>
  Option.match(had, {
    onNone: () => Lacking(h, texts),
    onSome: (value) =>
      value === null
        ? Sign(h, Icon(h, "check"), texts.included)
        : h.span.attr("lang", foreign(words, value)).children(value.text),
  });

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
          .children(h.dt.attr("lang", foreign(words, name)).children(name.text), h.dd(Had(h, words, texts, had))),
      ),
    );

/** What there is to know of a product before one configures it. */
export const Described = <M>(h: Html.H<M>, words: Wording, texts: StoreTexts, product: StoreProduct) =>
  h.section.class("stack").children(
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
 * The products of a section in columns, with a line for everything that they are compared by. What a narrow screen has
 * no room for beside each other can be moved there.
 */
export const Compared = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  {
    currency,
    cycle,
    extras,
    group,
  }: {
    readonly currency: Currency;
    /** How often one wants to pay. What cannot be paid for like that shows how it can. */
    readonly cycle: Offer["cycle"] | undefined;
    readonly extras: ReadonlyArray<StoreExtra>;
    readonly group: StoreGroup;
  },
) => {
  const { format, messages } = words;
  const { products, slug: section, traits } = group;
  const offerOf = (offers: ReadonlyArray<Offer> & { readonly 0: Offer }) =>
    Option.getOrElse(
      Array.findFirst(offers, (offer) => offer.cycle === cycle),
      () => offers[0],
    );
  const Line = <C extends View.Content<M>>(
    key: string,
    /** Nothing for a line that only has buttons. */
    name: { readonly text: string; readonly lang?: string | undefined } | null,
    cell: (product: StoreGroup["products"][number]) => C,
  ) =>
    h.tr
      .key(key)
      .children(
        name === null ? h.td() : h.th.attrs({ scope: "row", lang: name.lang }).children(name.text),
        ...Array.map(products, (product) => h.td.key(product.id).children(cell(product))),
      );
  return h.div.class("scroll").children(
    h.table
      .class("compared")
      .style({ "--products": `${products.length}` })
      .children(
        h.thead(
          h.tr(
            h.td(),
            ...Array.map(products, ({ id, name }) =>
              h.th
                .key(id)
                .attrs({ scope: "col", lang: foreign(words, name) })
                .children(name.text),
            ),
          ),
        ),
        h.tbody(
          Line("price", { text: texts.domain.price }, ({ offers }) => {
            const { price, setupFee } = offerOf(offers);
            return h.div(
              h.div.class("compared-price").children(format.shortMoney({ amount: price, currency })),
              setupFee > 0 &&
                h.div.class("faint small").children(texts.setupFee(format.money({ amount: setupFee, currency }))),
            );
          }),
          Line("cycle", { text: texts.billed }, ({ offers, periods, termDays }) => {
            const { cycle: billed } = offerOf(offers);
            return h.div(
              billed === "free" && termDays !== null ? format.days(termDays) : messages.vocabulary.cycle[billed],
              ...Limits(h, words, texts, { periods, termDays: billed === "free" ? null : termDays }),
            );
          }),
          ...Array.map(traits, ({ id, name }) =>
            Line(id, { text: name.text, lang: foreign(words, name) }, ({ traits: own }) =>
              Had(h, words, texts, Record.get(own, id)),
            ),
          ),
          ...Array.map(extras, ({ id, name, offers, products: having, value }) =>
            Line(
              id,
              { text: value === null ? name.text : texts.trait(name.text, value.text), lang: foreign(words, name) },
              (product) =>
                Array.contains(having, product.id)
                  ? h.span(priceOf(words, texts, currency, offerOf(offers)))
                  : Lacking(h, texts),
            ),
          ),
          Line("order", null, ({ id, isSoldOut, name, slug }) => {
            const href = CustomerRoute.Product.href({
              params: { group: section, product: slug },
              search: cycle === undefined ? {} : { cycle },
            });
            return isSoldOut
              ? h.a
                  .key(id)
                  .attr("href", href)
                  .children(Status(h, "quiet", texts.soldOut))
              : LinkButton(h, { label: texts.order, href }).attr("aria-label", texts.orderOne(name.text));
          }),
        ),
      ),
  );
};
