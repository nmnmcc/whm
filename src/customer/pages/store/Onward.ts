/** How it goes on once an order is placed: it is paid in the way that was chosen for it, and then its own page follows. */
import { Effect, Schema } from "effect";
import { Command } from "effect/ui";

import { GatewayName } from "#domain/Modules";
import { Placed } from "#domain/Orders";

import { CustomerClient } from "../../Client.ts";
import { OrderPayment } from "../../routes.ts";
import { payNow } from "../billing/PayNow.ts";
import { OrderWay } from "./Ordering.ts";

export const Onward = Schema.TaggedUnion({
  /** To the page of the order, with what there is to say of its payment. */
  Order: { payment: Schema.NullOr(OrderPayment) },
  /** To the page of a processor. Whoever gives up there comes back to their order. */
  Processor: { url: Schema.String },
  /** To where the money goes, if nobody waits for it until the customer says that they have sent it. */
  Transfer: { gateway: GatewayName },
});
export type Onward = typeof Onward.Type;

const { Order, Processor, Transfer } = Onward.cases;

/** Pays for an order. It stays placed whatever comes of that, and then they can pay on its page. */
export class PayOrder extends Command.Service<PayOrder>()("customer/PayOrder", {
  args: { placed: Placed, way: OrderWay },
  success: Onward,
}) {
  static readonly layer = this.toLayer(
    Effect.map(CustomerClient, ({ billing }) => ({ placed: { id: order, invoice }, way: { gateway, payMethodId } }) => {
      if (payMethodId !== null) {
        return Effect.map(payNow({ billing }, invoice, payMethodId), (payment) =>
          Order.make({ payment: payment === "pending" || payment === "failed" ? payment : null }),
        );
      }
      const params = { id: invoice.id };
      return billing.checkOut({ params, payload: { gateway, order } }).pipe(
        Effect.flatMap((checkout): Effect.Effect<Onward> => {
          if (checkout._tag === "Redirect") return Effect.succeed(Processor.make({ url: checkout.url.href }));
          if (checkout._tag !== "Transfer") return Effect.succeed(Order.make({ payment: "begun" }));
          return Effect.match(billing.announceTransfer({ params: { ...params, gateway } }), {
            onSuccess: () => Order.make({ payment: null }),
            onFailure: () => Transfer.make({ gateway }),
          });
        }),
        Effect.orElseSucceed(() => Order.make({ payment: null })),
      );
    }),
  );
}
