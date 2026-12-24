import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Number, Ref, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { CustomerClient } from "#customer/Client";
import { type Payment, payNow } from "#customer/pages/billing/PayNow";
import { Refused } from "#domain/Errors";
import { InvoiceId, PayMethodId } from "#domain/Ids";
import type { InvoiceName } from "#domain/Reference";

const card = PayMethodId.make("0198f000-0000-7000-8000-000000000001");
const invoice: typeof InvoiceName.Type = {
  id: InvoiceId.make("0198f000-0000-7000-8000-000000000002"),
  number: "1001",
  status: "unpaid",
};

const booked = () => Response.json({ isBooked: true });

/** What comes of paying an invoice if the server answers with this, and how often it was asked to take the money. */
const paying = Effect.fnUntraced(function* (
  billed: typeof InvoiceName.Type,
  method: PayMethodId | null,
  answer: Response,
) {
  const asked = yield* Ref.make(0);
  const server = HttpClient.make((request) =>
    Effect.as(Ref.update(asked, Number.increment), HttpClientResponse.fromWeb(request, answer)),
  ).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("https://billing.example")));
  const payment = yield* CustomerClient.pipe(
    Effect.flatMap((client) => payNow(client, billed, method)),
    // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Each time the server answers something else.
    Effect.provide(CustomerClient.layer.pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, server)))),
  );
  return [payment, yield* Ref.get(asked)] satisfies [Payment, number];
});

describe("An invoice of what was just ordered", () => {
  it.effect("is paid with the payment method that was chosen, and only if there is something to pay", () =>
    Effect.gen(function* () {
      const refusal = yield* Schema.encodeEffect(Refused)(new Refused({ rule: "payment_declined" }));
      const outcomes = yield* Effect.all([
        paying(invoice, card, booked()),
        paying(invoice, card, Response.json({ isBooked: false })),
        // The order stays, and whoever made it goes on with the invoice.
        paying(invoice, card, Response.json(refusal, { status: 409 })),
        paying(invoice, null, booked()),
        // Credit of the account paid for it.
        paying({ ...invoice, status: "paid" }, card, booked()),
      ]);
      assert.deepStrictEqual(outcomes, [
        ["paid", 1],
        ["pending", 1],
        ["failed", 1],
        ["none", 0],
        ["paid", 0],
      ]);
    }),
  );
});
