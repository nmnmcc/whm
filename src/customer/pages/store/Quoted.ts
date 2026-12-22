/** What the server says about the cart: what it costs, or which part of it cannot be ordered. */
import { Array, Option, pipe, Result, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { explain, type Failure } from "#components/Failure";
import type { Wording } from "#components/Words";
import { Cart } from "#domain/Cart";
import { Refused } from "#domain/Errors";
import type { Currency } from "#domain/Money";
import * as Problem from "#domain/Problem";
import type { CartQuote } from "#domain/Store";
import { sumsOf } from "#localization/Sums";

import { type Contents, renewedOf } from "../../Basket.ts";
import type { StoreTexts } from "./Shelf.ts";

const decode = Schema.decodeUnknownResult(Schema.toType(Cart), { reportInput: true });

/** What is in the basket as it is ordered, or why it is no order, such as that it is too much for one. */
export const cartOf = ({
  domains,
  items,
  promotion,
  renewals,
  renewedServices,
}: Contents): Result.Result<Cart, Problem.Problem> =>
  Result.mapError(
    decode({
      products: Array.map(items, ({ product }) => product),
      domains,
      renewals: renewedOf(renewals),
      renewedServices: Array.map(renewedServices, ({ id }) => id),
      promotion,
    }),
    ({ issue }): Problem.Problem =>
      Option.getOrElse(Array.head([...Problem.ofIssue(issue).values()]), () => ({ _tag: "Unknown" })),
  );

export type Asked = AsyncResult.AsyncResult<CartQuote, Failure>;

/** The price, unless it is the one of another cart that was there before. */
export const quotedFor = (
  result: Asked,
  { domains, items, renewals, renewedServices }: Contents,
): Option.Option<CartQuote> =>
  AsyncResult.isSuccess(result) &&
  result.value.products.length === items.length &&
  result.value.domains.length === domains.length &&
  result.value.renewals.length === renewals.length &&
  result.value.renewedServices.length === renewedServices.length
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

/** What is paid each time after the first. Taxes that come on top are not in it, as nobody knows those of later. */
export const laterOf = (
  { later, laterUntaxed }: StoreTexts,
  { taxes, taxInclusive }: Pick<CartQuote, "taxes" | "taxInclusive">,
  price: string,
): string => (taxInclusive || Array.isReadonlyArrayEmpty(taxes) ? later : laterUntaxed)(price);

const Entry = <M>(h: Html.H<M>, key: string, name: string, value: string) =>
  h.li.key(key).children(h.span.class("written").children(name), h.span.class("number").children(value));

type Priced = Pick<CartQuote["products"][number], "lines">;

/** What one thing in the cart is made of. */
export const Parts = <M>(h: Html.H<M>, { format }: Wording, currency: Currency, { lines }: Priced) =>
  h.ul
    .class("brief")
    .children(
      ...Array.map(lines, ({ amount, description }, index) =>
        Entry(h, `${index}`, description, format.money({ amount, currency })),
      ),
    );

/** What stands between the prices and what there is to pay, such as taxes. */
export const Additions = <M>(h: Html.H<M>, words: Wording, quote: CartQuote) => {
  const additions = Array.filter(sumsOf(quote, words), ({ isTotal }) => !isTotal);
  return (
    Array.isReadonlyArrayNonEmpty(additions) &&
    h.ul.class("brief").children(...Array.map(additions, ({ label, value }) => Entry(h, label, label, value)))
  );
};

/** What there is to pay, as far as it is known while it is asked for anew. */
export const Total = <M>(h: Html.H<M>, words: Wording, quote: CartQuote, { waiting }: Asked) =>
  h.div
    .attrs({ "aria-live": "polite", "aria-busy": waiting ? "true" : undefined })
    .children(
      ...Array.map(Array.filter(sumsOf(quote, words), Struct.get("isTotal")), ({ label, value }) =>
        h.p.key(label).class("sum-total").children(h.span(label), h.strong.class("figure").children(value)),
      ),
    );

/** Everything that is ordered. */
export const Ordered = <M>(h: Html.H<M>, words: Wording, quote: CartQuote) =>
  Parts(h, words, quote.currency, {
    lines: Array.flatMap<Priced, Priced["lines"][number]>(
      [...quote.products, ...quote.domains, ...quote.renewals, ...quote.renewedServices],
      ({ lines }) => lines,
    ),
  });
