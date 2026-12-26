/** What the basket costs for whoever looks at it, whether or not they have an account. */
import { Array, Effect, Match, Option, Result, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { known } from "#components/Everything";
import { explain, Failure } from "#components/Failure";
import type { Wording } from "#components/Words";
import { Cart } from "#domain/Cart";
import type { CustomerVisit } from "#domain/Site";
import { CartQuote, Look, Stranger } from "#domain/Store";

import type { Contents } from "../../Basket.ts";
import { CustomerClient } from "../../Client.ts";
import { beginningOf, demanding, type OpeningWritten } from "../entrance/Opening.ts";
import { lookOf } from "./Queries.ts";
import { cartOf } from "./Quoted.ts";

const readStranger = Schema.decodeOption(Stranger);

/** What of somebody new decides about the taxes, as soon as it says where they are. */
export const strangerOf = ({ address: { area, country }, taxId }: OpeningWritten): Stranger | null =>
  Option.getOrNull(readStranger({ country, area, taxId }));

/**
 * What is asked of an account that is made with the order. A registry wants to know how to reach whoever a domain is for,
 * and the invoice of a company has its address.
 */
export const asking = (
  visit: CustomerVisit,
  { domains }: { readonly domains: ReadonlyArray<unknown> },
  { isCompany, registrant }: { readonly registrant: unknown; readonly isCompany: boolean } = {
    registrant: null,
    isCompany: false,
  },
): CustomerVisit =>
  Array.isReadonlyArrayNonEmpty(domains) && registrant === null
    ? demanding(visit, ["address", "phone"])
    : isCompany
      ? demanding(visit, ["address"])
      : visit;

/**
 * What the form of an account begins with, with what an authority tells of the number that somebody has written into it.
 * What they have written themselves stays, as the form keeps that.
 */
export const beginningWith = (
  visit: CustomerVisit,
  name: string,
  { country, isCompany }: { readonly country: string | null; readonly isCompany: boolean },
  found: CartQuote["taxId"],
): OpeningWritten => {
  const begun = beginningOf(visit, name);
  const { address } = begun;
  return {
    ...begun,
    company: isCompany ? (found?.name ?? "") : begun.company,
    address:
      found !== null && found.address?.country === country && address.lines !== undefined
        ? { ...found.address, country: address.country }
        : address,
  };
};

const Asked = { ids: Schema.Array(Schema.String), cart: Cart };

/** A price with what it was asked for, so that nothing shows the price of what was in the basket a moment ago. */
export const Priced = Schema.Struct({ ...Asked, quote: CartQuote });
export type Priced = typeof Priced.Type;

export class PriceBasket extends Query.Service<PriceBasket>()("customer/PriceBasket", {
  ...known,
  args: { ...Asked, look: Look, stranger: Schema.NullOr(Stranger) },
  success: Priced,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      ({ store }) =>
        ({ cart, ids, look, stranger }) =>
          store.quote({ query: look, payload: stranger === null ? cart : { ...cart, stranger } }).pipe(
            Effect.map((quote) => ({ cart, ids, quote })),
            HttpApiClientError.wrap,
          ),
    ),
  );
}

/**
 * What to ask for a basket. For whoever has no account yet, that is also where they say that they are, or at first where
 * their browser is, as in the form of the checkout. So the cart costs there what it cost before. Nothing if the cart
 * cannot be ordered as it is.
 */
export const inquiryOf = (visit: CustomerVisit, contents: Contents, said?: Stranger | null) =>
  Result.match(cartOf(contents), {
    onFailure: () => undefined,
    onSuccess: (cart) => ({
      ids: Array.map(contents.items, Struct.get("id")),
      cart,
      look: lookOf(visit.reading),
      stranger:
        visit.session !== null ? null : said === undefined ? strangerOf(beginningOf(asking(visit, cart), "")) : said,
    }),
  });

/** What is wrong with all of it, if something is. What is wrong with one thing in it is said there. */
export const problemOf = (
  words: Wording,
  contents: Contents,
  priced: AsyncResult.AsyncResult<Priced, Failure>,
): string | null =>
  Result.match(cartOf(contents), {
    onFailure: Match.valueTags(words.messages.common.problem(words.format)),
    onSuccess: () => Option.getOrNull(Option.map(AsyncResult.error(priced), (failure) => explain(failure, words))),
  });

export type QuotedProduct = CartQuote["products"][number];
export type QuotedDomain = CartQuote["domains"][number];

/** What the price says of something in the basket, once it was asked for that. */
export const productIn = ({ ids, quote }: Priced, id: string): Option.Option<QuotedProduct> =>
  Option.flatMap(
    Array.findFirstIndex(ids, (one) => one === id),
    (index) => Array.get(quote.products, index),
  );
export const domainIn = ({ quote }: Priced, name: string): Option.Option<QuotedDomain> =>
  Array.findFirst(quote.domains, (domain) => domain.name === name);
