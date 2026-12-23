/** Orders a renewal and pays for it with a payment method that is kept, in one step. */
import { Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { Everything } from "#components/Everything";
import { Failure } from "#components/Failure";
import { PayMethodId } from "#domain/Ids";
import { Placed, RenewalOrder } from "#domain/Orders";

import { CustomerClient } from "../../Client.ts";

export const Renewed = Schema.Struct({
  placed: Placed,
  /** Whether the invoice is paid. If not, the payment is under way, failed, or was not asked for. */
  payment: Schema.Literals(["paid", "pending", "failed", "none"]),
});
export type Renewed = typeof Renewed.Type;

/** Once it is ordered, it stays ordered: whoever could not pay goes on with its invoice. */
export class RenewNow extends Command.Service<RenewNow>()("customer/RenewNow", {
  args: { order: Schema.toType(RenewalOrder), method: Schema.NullOr(PayMethodId) },
  success: Schema.toType(Renewed),
  error: Failure,
  invalidates: () => [Everything],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      ({ billing, orders }) =>
        ({ method, order }) =>
          Effect.gen(function* () {
            const placed = yield* orders.renew({ payload: order });
            if (placed.invoice.status !== "unpaid") return { placed, payment: "paid" } as const;
            if (method === null) return { placed, payment: "none" } as const;
            const payment = yield* billing
              .pay({ params: { id: placed.invoice.id }, payload: { payMethodId: method } })
              .pipe(
                Effect.map(({ isBooked }) => (isBooked ? ("paid" as const) : ("pending" as const))),
                Effect.orElseSucceed(() => "failed" as const),
              );
            return { placed, payment };
          }).pipe(HttpApiClientError.wrap),
    ),
  );
}
