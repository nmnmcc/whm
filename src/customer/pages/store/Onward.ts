/** How it goes on once an order is placed: it is paid in the way that was chosen for it, and then its own page follows. */
import { Effect, Schema } from "effect";
import { Command, Router } from "effect/ui";

import { Leave } from "#components/Leave";
import { mayAccess } from "#domain/Access";
import { GatewayName } from "#domain/Modules";
import { Placed } from "#domain/Orders";
import type { CustomerVisit } from "#domain/Site";

import { CustomerClient } from "../../Client.ts";
import { CustomerRoute, OrderPayment } from "../../routes.ts";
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

const Here = Router.navigable(CustomerRoute);

/**
 * Shows what came of the order in the place of the page where it was placed, so that whoever comes back from a processor
 * without having paid finds it there. Somebody new is a customer from now on, which only a page learns that is loaded anew.
 */
export const arriving = ({ session }: CustomerVisit, { id, invoice }: Placed, onward: Onward) => {
  const payment = onward._tag === "Order" ? (onward.payment ?? undefined) : undefined;
  const order = { params: { id }, search: { payment } };
  const [shown, address] =
    onward._tag === "Transfer"
      ? ([
          Here.BankTransfer.replace({ params: { id: invoice.id, gateway: onward.gateway } }),
          CustomerRoute.BankTransfer.href({ params: { id: invoice.id, gateway: onward.gateway } }),
        ] as const)
      : ([Here.Order.replace(order), CustomerRoute.Order.href(order)] as const);
  const away = onward._tag === "Processor" ? onward.url : session === null ? address : null;
  return [Command.asNoop(shown), ...(away === null ? [] : [Leave.make({ to: away }).pipe(Command.asNoop)])] as const;
};

/** Whether there is something to pay for an order at once, and somebody who may do that has chosen how. */
export const isPaidAtOnce = ({ session }: CustomerVisit, { invoice }: Placed, way: OrderWay | null): way is OrderWay =>
  way !== null && invoice.status === "unpaid" && (session === null || mayAccess(session, "billing"));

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
