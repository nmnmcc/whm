/** What the basket costs for whoever looks at it, whether or not they have an account. */
import { Array, Effect, Option, Result, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Query } from "effect/ui";

import { known } from "#components/Everything";
import { Failure } from "#components/Failure";
import { Cart } from "#domain/Cart";
import type { CustomerVisit } from "#domain/Site";
import { CartQuote, Look, Stranger } from "#domain/Store";

import type { Contents } from "../../Basket.ts";
import { CustomerClient } from "../../Client.ts";
import { beginningOf, type OpeningWritten, reachableIn } from "../entrance/Opening.ts";
import { lookOf } from "./Queries.ts";
import { cartOf } from "./Quoted.ts";

const readStranger = Schema.decodeOption(Stranger);

/** What of somebody new decides about the taxes, as soon as it says where they are. */
export const strangerOf = ({ address: { area, country }, taxId }: OpeningWritten): Stranger | null =>
  Option.getOrNull(readStranger({ country, area, taxId }));

/** What is asked of an account that is made with the order. */
export const asking = (
  visit: CustomerVisit,
  { domains }: { readonly domains: ReadonlyArray<unknown> },
  registrant: unknown = null,
): CustomerVisit => (Array.isReadonlyArrayNonEmpty(domains) && registrant === null ? reachableIn(visit) : visit);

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
