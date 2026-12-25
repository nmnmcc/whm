/** What the server says about the cart: what it costs, or which part of it cannot be ordered. */
import { Array, Option, pipe, Result, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { explain, type Failure } from "#components/Failure";
import type { Wording } from "#components/Words";
import { Cart } from "#domain/Cart";
import * as Problem from "#domain/Problem";
import type { CartQuote } from "#domain/Store";
import { refusalText } from "#localization/Refusals";
import { sumsOf, type Summed } from "#localization/Sums";

import type { Contents } from "../../Basket.ts";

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

/** Why it cannot be ordered: all of it, or the first part that cannot. */
export const refusalOf = (words: Wording, result: Asked): Option.Option<string> =>
  Option.orElse(
    Option.map(AsyncResult.error(result), (error) => explain(error, words)),
    () =>
      Option.flatMap(AsyncResult.value(result), ({ domains, products }) =>
        pipe(
          Array.flatMap([...products, ...domains], ({ refusal }) => (refusal === null ? [] : [refusal])),
          Array.head,
          Option.map((refusal) => refusalText(refusal, words.messages)),
        ),
      ),
  );

/** The price of all of it, if there is one. */
export const wholePrice = (result: Asked): CartQuote | null =>
  AsyncResult.isSuccess(result) &&
  !Array.some([...result.value.products, ...result.value.domains], ({ refusal }) => refusal !== null)
    ? result.value
    : null;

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
