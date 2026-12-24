/** Orders a renewal and pays for it with a payment method that is kept, in one step. */
import { Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { Everything } from "#components/Everything";
import { Failure } from "#components/Failure";
import { PayMethodId } from "#domain/Ids";
import { Placed, RenewalOrder } from "#domain/Orders";

import { CustomerClient } from "../../Client.ts";
import { Payment, payNow } from "../billing/PayNow.ts";

export const Renewed = Schema.Struct({ placed: Placed, payment: Payment });
export type Renewed = typeof Renewed.Type;

export class RenewNow extends Command.Service<RenewNow>()("customer/RenewNow", {
  args: { order: Schema.toType(RenewalOrder), method: Schema.NullOr(PayMethodId) },
  success: Schema.toType(Renewed),
  error: Failure,
  invalidates: () => [Everything],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      (client) =>
        ({ method, order }) =>
          Effect.gen(function* () {
            const placed = yield* client.orders.renew({ payload: order });
            return { placed, payment: yield* payNow(client, placed.invoice, method) };
          }).pipe(HttpApiClientError.wrap),
    ),
  );
}
