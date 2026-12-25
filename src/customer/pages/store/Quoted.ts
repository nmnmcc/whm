/** What the server says about the cart: what it costs, or which part of it cannot be ordered. */
import { Array, Option, pipe, Result, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { explain, type Failure } from "#components/Failure";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import { Cart } from "#domain/Cart";
import { Refused } from "#domain/Errors";
import type { Currency } from "#domain/Money";
import * as Problem from "#domain/Problem";
import type { CartQuote } from "#domain/Store";
import { sumsOf, type Summed } from "#localization/Sums";

import type { Contents } from "../../Basket.ts";
import type { StoreTexts } from "./Shelf.ts";

const decode = Schema.decodeUnknownResult(Schema.toType(Cart), { reportInput: true });

/** What is in the basket as it is ordered, or why it is no order, such as that it is too much for one. */
export const cartOf = ({ domains, items, promotion }: Contents): Result.Result<Cart, Problem.Problem> =>
  Result.mapError(
    decode({
      products: Array.map(items, ({ product }) => product),
      domains,
      renewals: [],
      renewedServices: [],
      promotion,
    }),
    ({ issue }): Problem.Problem =>
      Option.getOrElse(Array.head([...Problem.ofIssue(issue).values()]), () => ({ _tag: "Unknown" })),
  );

export type Asked = AsyncResult.AsyncResult<CartQuote, Failure>;

/** The price, unless it is the one of another cart that was there before. */
export const quotedFor = (result: Asked, { domains, items }: Contents): Option.Option<CartQuote> =>
  AsyncResult.isSuccess(result) &&
  result.value.products.length === items.length &&
  result.value.domains.length === domains.length
    ? Option.some(result.value)
    : Option.none();

const isRefused = Schema.is(Refused);

export interface Refusal {
  /** The part of the cart that is refused, such as `products.1`. Nothing if it is the whole, or if something else is wrong. */
  readonly part: string | undefined;
  readonly text: string;
}

export const refusalOf = (words: Wording, result: Asked): Option.Option<Refusal> =>
  pipe(
    AsyncResult.error(result),
    Option.map((error) => ({ part: isRefused(error) ? error.part : undefined, text: explain(error, words) })),
  );

/** A line of a sum, with what else there is to say of it. */
export const Entry = <M>(h: Html.H<M>, key: string, name: string, value: string, details: ReadonlyArray<string> = []) =>
  h.li
    .key(key)
    .children(
      h.div
        .class("written")
        .children(
          name,
          ...Array.map(details, (detail, index) => h.div.key(`${index}`).class("faint small").children(detail)),
        ),
      h.span.class("number").children(value),
    );

type Priced = Pick<CartQuote["products"][number], "lines">;

/** The lines of everything that is ordered. */
export const orderedOf = ({ domains, products }: CartQuote): Priced["lines"] =>
  Array.flatMap<Priced, Priced["lines"][number]>([...products, ...domains], ({ lines }) => lines);

export const entriesOf = <M>(h: Html.H<M>, { format }: Wording, currency: Currency, lines: Priced["lines"]) =>
  Array.map(lines, ({ amount, details, name }, index) =>
    Entry(h, `${index}`, name, format.money({ amount, currency }), details),
  );

/** What one thing in the cart is made of. */
export const Parts = <M>(h: Html.H<M>, words: Wording, currency: Currency, { lines }: Priced) =>
  h.ul.class("brief").children(...entriesOf(h, words, currency, lines));

/** What a promotion takes off all of it. */
export const Reduced = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { cart }: StoreTexts,
  { currency, promotion }: Pick<CartQuote, "currency" | "promotion">,
) =>
  promotion !== null &&
  Entry(
    h,
    "promotion",
    cart.codeUsed(promotion.code),
    format.money({ amount: Amount.negate(promotion.off), currency }),
  );

/** What stands between the prices and what there is to pay, such as taxes. */
export const Additions = <M>(h: Html.H<M>, words: Wording, quote: Summed) => {
  const additions = Array.filter(sumsOf(quote, words), ({ isTotal }) => !isTotal);
  return (
    Array.isReadonlyArrayNonEmpty(additions) &&
    h.ul.class("brief").children(...Array.map(additions, ({ label, value }) => Entry(h, label, label, value)))
  );
};

/** What there is to pay, as far as it is known while it is asked for anew. */
export const Total = <M>(h: Html.H<M>, words: Wording, quote: Summed, { waiting }: { readonly waiting: boolean }) =>
  h.div
    .attrs({ "aria-live": "polite", "aria-busy": waiting ? "true" : undefined })
    .children(
      ...Array.map(Array.filter(sumsOf(quote, words), Struct.get("isTotal")), ({ label, value }) =>
        h.p.key(label).class("sum-total").children(h.span(label), h.strong.class("figure").children(value)),
      ),
    );

/** Everything that is ordered. */
export const Ordered = <M>(h: Html.H<M>, words: Wording, texts: StoreTexts, quote: CartQuote) =>
  h.ul
    .class("brief")
    .children(...entriesOf(h, words, quote.currency, orderedOf(quote)), Reduced(h, words, texts, quote));
