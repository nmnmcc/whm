/** What the checkout ends with: what is in the form is ordered, or a quote is made of it. */
import { Effect, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { changing } from "#components/Everything";
import { Failure } from "#components/Failure";
import { QuoteId } from "#domain/Ids";
import { OrderToQuote, Placed, Placement } from "#domain/Orders";

import { CustomerClient } from "../../Client.ts";
import type { HandedOn } from "./HandOn.ts";

export const Wanted = Schema.TaggedUnion({
  Order: { placement: Schema.toType(Placement) },
  Quote: { order: Schema.toType(OrderToQuote) },
});
export type Wanted = typeof Wanted.Type;

const { Ordered, Quoted } = Schema.TaggedUnion({ Ordered: { placed: Placed }, Quoted: { id: QuoteId } }).cases;

/** The same order for whoever has it handed on to them, if somebody does. */
export const wantedFrom = (placement: Placement, handedOn: HandedOn | null): Wanted => {
  if (handedOn === null) return Wanted.cases.Order.make({ placement });
  if (handedOn._tag === "Link") {
    const payer = Struct.omit(handedOn, ["_tag"]);
    return Wanted.cases.Order.make({ placement: { ...placement, gateway: null, payer } });
  }
  return Wanted.cases.Quote.make({
    order: {
      ...Struct.pick(placement, ["notes", "referrer", "registrant", "total"]),
      ...Struct.omit(handedOn, ["_tag"]),
      cart: Struct.pick(placement.cart, ["domains", "products", "promotion"]),
    },
  });
};

export class PlaceOrder extends Command.Service<PlaceOrder>()("customer/PlaceOrder", {
  args: { wanted: Wanted },
  success: Schema.toType(Schema.Union([Ordered, Quoted])),
  error: Failure,
  ...changing,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      ({ orders, quotes }) =>
        ({ wanted }) =>
          wanted._tag === "Order"
            ? orders.place({ payload: wanted.placement }).pipe(
                Effect.map((placed) => Ordered.make({ placed })),
                HttpApiClientError.wrap,
              )
            : quotes.make({ payload: wanted.order }).pipe(
                Effect.map((id) => Quoted.make({ id })),
                HttpApiClientError.wrap,
              ),
    ),
  );
}
