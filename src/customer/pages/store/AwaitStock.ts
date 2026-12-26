/** Has the account wait for a product that is sold out, or sends a link to the address of whoever has no account. */
import { Effect, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { changing } from "#components/Everything";
import { Failure } from "#components/Failure";
import { ProductId } from "#domain/Ids";
import { StrangerWait } from "#domain/StockWaits";

import { CustomerClient } from "../../Client.ts";

export class AwaitStock extends Command.Service<AwaitStock>()("customer/AwaitStock", {
  args: {
    productId: ProductId,
    wait: Schema.toType(Schema.Struct({ ...StrangerWait.fields, email: Schema.NullOr(StrangerWait.fields.email) })),
  },
  success: Schema.Void,
  error: Failure,
  ...changing,
}) {
  static readonly layer = this.toLayer(
    Effect.map(CustomerClient, ({ orders, store }) => ({ productId: id, wait: { email, ...wait } }) => {
      const params = { id };
      return email === null
        ? HttpApiClientError.wrap(orders.awaitStock({ params, payload: Struct.pick(wait, ["choices", "quantity"]) }))
        : HttpApiClientError.wrap(store.awaitStock({ params, payload: { ...wait, email } }));
    }),
  );
}
