/**
 * Payments on a page of Acme. The API that this speaks to is made up: change
 * it to that of the provider, and the answers in the test as well.
 */
import { Domain, Gateway, Http, Money, Plugin, Setting } from "@nmnmcc/wsctl/plugin";
import { Effect, Option, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import { name, texts } from "./texts.ts";

const base = "https://api.acme.example/v1";

/** The name of a payment at Acme. It becomes part of an address, so it is checked before that. */
const PaymentId = Schema.String.check(Schema.isPattern(/^pay_[A-Za-z0-9]+$/));

const Payment = Schema.Struct({
  id: PaymentId,
  status: Schema.Literals(["open", "paid", "failed"]),
  /** What wsctl gave Acme to keep with the payment: what it pays. */
  reference: Schema.String,
  /** In the smallest unit of the currency. */
  amount: Money.Amount.Amount,
  currency: Domain.CurrencyCode,
  /** The page on which the customer pays. */
  page: Gateway.Page,
});

/** What Acme sends when a payment has changed. */
const Notice = Schema.Struct({ payment: PaymentId });

export const gateway = Gateway.make({
  settings: Schema.Struct({ apiKey: Setting.Secret }),
  means: "online",
  open: Effect.fnUntraced(function* ({ apiKey }) {
    const { verifying: client } = yield* Http.Http;

    const ask = Effect.fnUntraced(function* (request: HttpClientRequest.HttpClientRequest) {
      const answer = yield* Http.exchange(client, HttpClientRequest.bearerToken(request, apiKey));
      if (!Http.isSuccess(answer)) return yield* Gateway.failure(answer.status, answer.text);
      return yield* Http.json(Payment)(answer);
    });

    return {
      checkout: Effect.fnUntraced(function* ({ amount: money, cancelUrl, notifyUrl, payableId, returnUrl }) {
        const { code } = money.currency;
        const { page: url } = yield* ask(
          HttpClientRequest.post(`${base}/payments`).pipe(
            HttpClientRequest.bodyJsonUnsafe({
              amount: yield* Money.toUnits(money, Money.usualDecimals(code)),
              currency: code,
              reference: payableId,
              returnUrl,
              cancelUrl,
              notifyUrl,
            }),
          ),
        );
        return { _tag: "Redirect", url } satisfies Gateway.Redirect;
      }),

      // Anyone can send a notification. So it is only taken as a hint to ask Acme, and what Acme answers is booked.
      notified: Effect.fnUntraced(function* (notification) {
        const { payment: id } = yield* Gateway.notice(Notice)(notification);
        const payment = yield* ask(HttpClientRequest.get(`${base}/payments/${id}`));
        const payableId = Gateway.payableIn(payment.reference);
        // The account may be in use elsewhere: a payment without a reference of wsctl is not for it.
        if (Option.isNone(payableId)) return [];
        const own = { payableId: payableId.value, reference: payment.id };
        const { amount, currency, status } = payment;
        if (status === "paid") {
          const paid = Money.fromUnits(amount, currency, Money.usualDecimals(currency));
          return [{ _tag: "Paid", ...own, amount: paid, fee: null, kept: null }] satisfies ReadonlyArray<Gateway.Event>;
        }
        return status === "failed"
          ? ([{ _tag: "Failed", ...own, reason: status }] satisfies ReadonlyArray<Gateway.Event>)
          : [];
      }),
    };
  }),
});

export default Plugin.make({ name, texts, provides: { gateways: { [name]: gateway } } });
