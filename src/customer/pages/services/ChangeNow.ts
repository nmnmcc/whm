/** Changes the plan of a service, and pays for it with a payment method that is kept, in one step. */
import { Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { Everything } from "#components/Everything";
import { Failure } from "#components/Failure";
import { PayMethodId, ServiceId } from "#domain/Ids";
import { InvoiceName } from "#domain/Reference";
import { ServiceChange } from "#domain/Upgrades";

import { CustomerClient } from "../../Client.ts";
import { Payment, payNow } from "../billing/PayNow.ts";

/** The invoice is nothing if there was nothing to pay. */
export const Changed = Schema.Struct({ invoice: Schema.NullOr(InvoiceName), payment: Payment });

export class ChangeNow extends Command.Service<ChangeNow>()("customer/ChangeNow", {
  args: { id: ServiceId, change: Schema.toType(ServiceChange), method: Schema.NullOr(PayMethodId) },
  success: Schema.toType(Changed),
  error: Failure,
  invalidates: () => [Everything],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      (client) =>
        ({ change, id, method }) =>
          Effect.gen(function* () {
            const invoice = yield* client.services.change({ params: { id }, payload: change });
            return { invoice, payment: invoice === null ? "paid" : yield* payNow(client, invoice, method) } as const;
          }).pipe(HttpApiClientError.wrap),
    ),
  );
}
