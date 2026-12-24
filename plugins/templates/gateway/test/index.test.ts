import { assert, layer } from "@effect/vitest";
import { bodiesOf, complete, computer, database, json, open, payable, problemsOf } from "@nmnmcc/wsctl/plugin/testing";
import { Effect } from "effect";
import { Headers } from "effect/http";

import plugin, { gateway } from "../src/index.ts";

const payment = {
  id: "pay_1",
  status: "open",
  reference: payable.payableId,
  amount: 12345,
  currency: "USD",
  page: "https://pay.acme.example/pay_1",
};

/** What arrives where Acme sends its notifications. */
const notification = (body: string) => ({ url: payable.notifyUrl, headers: Headers.empty, body });

layer(database())("Acme", (it) => {
  it("loads", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("sends the customer to the page on which they pay", () =>
    Effect.gen(function* () {
      const { calls, opened, received } = yield* open(gateway, { apiKey: "secret" }, () => json(payment));
      assert.deepStrictEqual(yield* complete(opened).checkout(payable, computer), {
        _tag: "Redirect",
        url: new URL("https://pay.acme.example/pay_1"),
      });
      assert.deepStrictEqual(yield* calls, ["POST /v1/payments"]);
      const [asked] = yield* bodiesOf(yield* received);
      assert.deepInclude(asked, { amount: 12345, currency: "USD", reference: payable.payableId });
    }),
  );

  it.effect("books what Acme says of a payment, and not what a notification says", () =>
    Effect.gen(function* () {
      const { calls, opened } = yield* open(gateway, { apiKey: "secret" }, () => json({ ...payment, status: "paid" }));
      assert(opened.notified !== undefined);
      assert.deepStrictEqual(yield* opened.notified(notification(`{"payment":"pay_1","status":"failed"}`)), [
        {
          _tag: "Paid",
          payableId: payable.payableId,
          reference: "pay_1",
          amount: payable.amount,
          fee: null,
          kept: null,
        },
      ]);
      assert.deepStrictEqual(yield* calls, ["GET /v1/payments/pay_1"]);
    }),
  );
});
