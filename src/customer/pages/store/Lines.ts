/** An order line by line: what each costs, or why it cannot be ordered, and how the basket is without it. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { foreign } from "#components/Prose";
import type { Wording } from "#components/Words";
import type { KeptDomain } from "#domain/Cart";
import type { ProductId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Currency } from "#domain/Money";
import type { CartQuote } from "#domain/Store";
import type { DomainExtra } from "#domain/Vocabulary";
import { refusalText } from "#localization/Refusals";

import { Change, type Contents, type Item } from "../../Basket.ts";
import { domainIn, type Priced, productIn, type QuotedDomain, type QuotedProduct } from "./Priced.ts";
import type { StoreTexts } from "./Shelf.ts";

/** What takes something out of the basket, and what puts it back as it was. */
export const Removal = Schema.Struct({ name: Schema.String, out: Change, back: Change });
export type Removal = typeof Removal.Type;

export interface Line {
  readonly key: string;
  readonly name: string;
  /** The language of its name, if that is not the one of the page. */
  readonly lang: Language | undefined;
  /** What tells it from others of that name, if there are any: the address that a product is for. */
  readonly address: string | null;
  readonly details: ReadonlyArray<string>;
  /** How often it is paid. */
  readonly cycle: string;
  /** Nothing as long as nobody can say what it costs. */
  readonly amount: string | null;
  /** Why it cannot be ordered, if it cannot. */
  readonly refusal: string | null;
  /** Nothing for a fee, which goes with what it is for. */
  readonly removal: Removal | null;
}

/** The first line of each part is about the part itself. A set-up fee follows it. */
const isFirstOf = <A>(lines: ReadonlyArray<A>, index: number, isSame: (one: A) => boolean): boolean =>
  Option.contains(Array.findFirstIndex(lines, isSame), index);

/** The address that a product is for, if the basket has another of that name. */
export const addressAmong = ({ format }: Wording, items: ReadonlyArray<Item>, { id, product }: Item): string | null =>
  product.domain !== null &&
  Array.some(items, (other) => other.id !== id && other.product.productId === product.productId)
    ? format.host(product.domain)
    : null;

const ofItem = (
  words: Wording,
  item: Item,
  address: string | null,
  currency: Currency | null,
  { lines, refusal }: Pick<QuotedProduct, "lines" | "refusal">,
): ReadonlyArray<Line> => {
  const { format, messages } = words;
  const { cycle: cycles } = messages.vocabulary;
  const { id, name, product } = item;
  const back = Change.Put({ items: [item], domains: [] });
  const without = (addonId: ProductId): Change =>
    Change.Put({
      items: [
        {
          ...item,
          product: { ...product, addons: Array.filter(product.addons, (addon) => addon.productId !== addonId) },
        },
      ],
      domains: [],
    });
  const isIn = (addonId: ProductId | null) =>
    addonId === null || Array.some(product.addons, ({ productId }) => productId === addonId);
  const told = (called: string) => (address === null ? called : messages.invoice.named(called, address));
  return currency === null || Array.isReadonlyArrayEmpty(lines)
    ? [
        {
          key: id,
          name: name.text,
          lang: foreign(words, name),
          address,
          details: product.domain === null ? [] : [format.host(product.domain)],
          cycle: cycles[product.cycle],
          amount: null,
          refusal: refusal === null ? null : refusalText(refusal, messages),
          removal: { name: told(name.text), out: Change.ItemRemoved({ id }), back },
        },
      ]
    : pipe(
        // What was taken out just now is gone before anybody has said what the rest costs.
        Array.filter(lines, ({ addonId }) => isIn(addonId)),
        (left) =>
          Array.map(left, ({ addonId, amount, cycle, details, name: called }, index) => ({
            key: `${id} ${index}`,
            name: called,
            lang: undefined,
            address: addonId === null ? address : null,
            details,
            cycle: cycles[cycle],
            amount: format.money({ amount, currency }),
            refusal: null,
            removal: isFirstOf(left, index, (one) => one.addonId === addonId)
              ? { name: told(called), out: addonId === null ? Change.ItemRemoved({ id }) : without(addonId), back }
              : null,
          })),
      );
};

const ofDomain = (
  words: Wording,
  { cart }: StoreTexts,
  domain: KeptDomain,
  currency: Currency | null,
  { lines, refusal }: Pick<QuotedDomain, "lines" | "refusal">,
): ReadonlyArray<Line> => {
  const { format, messages } = words;
  const { extras, kind, name, years } = domain;
  const host = format.host(name);
  const cycle = cart.years(format.count(years));
  const back = Change.Put({ items: [], domains: [domain] });
  const out = Change.DomainRemoved({ name });
  const without = (extra: DomainExtra): Change =>
    Change.Put({ items: [], domains: [{ ...domain, extras: Array.filter(extras, (one) => one !== extra) }] });
  return currency === null || Array.isReadonlyArrayEmpty(lines)
    ? [
        {
          key: name,
          name: host,
          lang: undefined,
          address: null,
          details: [messages.vocabulary.domainKind[kind]],
          cycle,
          amount: null,
          refusal: refusal === null ? null : refusalText(refusal, messages),
          removal: { name: host, out, back },
        },
      ]
    : pipe(
        Array.filter(lines, ({ extra }) => extra === null || Array.contains(extras, extra)),
        Array.map(({ amount, details, extra, name: called }) => ({
          key: `${name} ${extra ?? ""}`,
          name: called,
          lang: undefined,
          address: null,
          details,
          cycle,
          amount: format.money({ amount, currency }),
          refusal: null,
          removal: { name: called, out: extra === null ? out : without(extra), back },
        })),
      );
};

const unpriced = { lines: [], refusal: null } as const;

/** Everything in the basket. What was put in just now has no price yet. */
export const linesIn = (
  words: Wording,
  texts: StoreTexts,
  { domains, items }: Contents,
  priced: Priced | null,
): ReadonlyArray<Line> => {
  const currency = priced?.quote.currency ?? null;
  const known = Option.fromNullOr(priced);
  return [
    ...Array.flatMap(items, (item) =>
      ofItem(
        words,
        item,
        addressAmong(words, items, item),
        currency,
        Option.getOrElse(
          Option.flatMap(known, (all) => productIn(all, item.id)),
          () => unpriced,
        ),
      ),
    ),
    ...Array.flatMap(domains, (domain) =>
      ofDomain(
        words,
        texts,
        domain,
        currency,
        Option.getOrElse(
          Option.flatMap(known, (all) => domainIn(all, domain.name)),
          () => unpriced,
        ),
      ),
    ),
  ];
};

/** What is priced and in no basket yet. */
export const linesOf = (
  { format, messages }: Wording,
  { currency, domains, products }: CartQuote,
): ReadonlyArray<Line> =>
  Array.map(
    [
      ...Array.flatMap(products, Struct.get("lines")),
      ...Array.flatMap(domains, ({ lines }) => Array.map(lines, (line) => ({ ...line, cycle: null }))),
    ],
    ({ amount, cycle, details, name }, index) => ({
      key: `${index}`,
      name,
      lang: undefined,
      address: null,
      details,
      cycle: cycle === null ? "" : messages.vocabulary.cycle[cycle],
      amount: format.money({ amount, currency }),
      refusal: null,
      removal: null,
    }),
  );

/** One line in a sum, with what takes it out where a page can do that. */
export const LineEntry = <M>(
  h: Html.H<M>,
  words: Wording,
  { cart }: StoreTexts,
  { amount, details, key, lang, name, refusal, removal }: Line,
  onRemove: ((removal: Removal) => M) | null,
) =>
  h.li
    .key(key)
    .children(
      h.div
        .class("written")
        .children(
          (refusal === null ? h.span : h.del).attr("lang", lang).children(name),
          ...Array.map(refusal === null ? details : [refusal], (detail, index) =>
            h.div.key(`${index}`).class("faint small").children(detail),
          ),
        ),
      h.div
        .class("line-end")
        .children(
          h.span.class("number").children(amount ?? "–"),
          onRemove !== null &&
            removal !== null &&
            Button(h, { label: words.messages.common.takeOut, look: "text", onPress: onRemove(removal) }).attr(
              "aria-label",
              cart.remove(removal.name),
            ),
        ),
    );
