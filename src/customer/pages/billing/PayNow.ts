/** Pays for something right after it was ordered, with a payment method that is kept. */
import { Effect, Schema } from "effect";

import type { PayMethodId } from "#domain/Ids";
import type { InvoiceName } from "#domain/Reference";

import type { CustomerClient } from "../../Client.ts";

/** Whether the invoice is paid. If not, the payment is under way, failed, or was not asked for. */
export const Payment = Schema.Literals(["paid", "pending", "failed", "none"]);
export type Payment = typeof Payment.Type;

/** What is ordered stays ordered if this fails: whoever could not pay goes on with the invoice. */
export const payNow = (
  { billing }: Pick<CustomerClient["Service"], "billing">,
  { id, status }: typeof InvoiceName.Type,
  method: PayMethodId | null,
): Effect.Effect<Payment> => {
  if (status !== "unpaid") return Effect.succeed("paid");
  if (method === null) return Effect.succeed("none");
  return billing.pay({ params: { id }, payload: { payMethodId: method } }).pipe(
    Effect.map(({ isBooked }): Payment => (isBooked ? "paid" : "pending")),
    Effect.orElseSucceed((): Payment => "failed"),
  );
};
