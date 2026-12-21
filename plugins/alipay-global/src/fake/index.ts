/**
 * Antom as its documentation describes it, for tests and for the demo. It
 * verifies what the plugin signs with the merchant's public key, signs what it
 * answers and notifies with a key of its own, and refuses what Antom refuses
 * with Antom's result codes. Alipay pays charges and refunds at once.
 *
 * Beyond what every fake has, it lets the holder authorise auto debit on the
 * page that the plugin sent them to, and sends notifications to the address
 * that the operator sets in Antom Dashboard.
 */
import { Domain, type Gateway, Money } from "@nmnmcc/wsctl/plugin";
import type { Received, Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Effect, Option, type Record, Ref, Schema, String } from "effect";
import { SecureRandom } from "effect/crypto";
import { Headers } from "effect/http";

import * as Signing from "../Signing.ts";
import { antomPrivateKey, antomPublicKey, merchantPrivateKey, merchantPublicKey } from "./keys.ts";

export interface Fake {
  /** The settings with which the module talks to this fake, keys included. */
  readonly settings: Schema.Json;
  /** What Antom answers to a request of the module. */
  readonly answer: (received: Received) => Effect.Effect<Reply>;
  /** The payments that wait to be paid, the latest first, with the code that a computer shows. */
  readonly waiting: Effect.Effect<
    ReadonlyArray<{
      readonly trade: string;
      readonly code: string | null;
      readonly amount: string;
      readonly currency: string;
      readonly subject: string;
    }>
  >;
  /** Pays a payment as the customer would in Alipay's app, and gives the notification that Antom then sends. */
  readonly pay: (trade: string) => Effect.Effect<Gateway.Notification>;
  /** The holder agrees on the page of an authorisation, and is sent back to the address that Alipay gives. */
  readonly authorize: (page: URL) => Effect.Effect<URL>;
  /** A notification as Antom signs it, to an address set in Antom Dashboard. */
  readonly notify: (url: URL, content: Schema.Json) => Effect.Effect<Gateway.Notification>;
}

const clientId = "SANDBOX_5X00000000000000";

/** The settings of the module for this fake, as the operator would enter them. */
export const settings = {
  clientId,
  privateKey: merchantPrivateKey,
  antomPublicKey,
  region: "asia",
  settlementCurrency: "USD",
  keepAccounts: true,
};

const host = "open-sea-global.alipay.com";
const base = "/ams/sandbox/api";

const Amount = Schema.Struct({ currency: Schema.String, value: Schema.String });
type Amount = typeof Amount.Type;

type Status = "PROCESSING" | "SUCCESS" | "CANCELLED";

interface Payment {
  /** Ours, `paymentRequestId`. */
  readonly request: string;
  /** Antom's, `paymentId`. */
  readonly id: string;
  readonly amount: Amount;
  readonly description: string;
  readonly notifyUrl: string;
  /** What a computer shows to scan. A charge has none. */
  readonly code: string | null;
  readonly status: Status;
  readonly refunds: ReadonlyArray<{ readonly request: string; readonly id: string; readonly value: string }>;
}

interface Authorization {
  readonly state: string;
  readonly redirect: string;
  readonly code: string | null;
  readonly token: string | null;
  readonly revoked: boolean;
}

interface State {
  readonly payments: ReadonlyArray<Payment>;
  readonly authorizations: ReadonlyArray<Authorization>;
}

const Pay = Schema.Struct({
  productCode: Schema.String,
  paymentRequestId: Schema.String,
  paymentAmount: Amount,
  order: Schema.Struct({ orderDescription: Schema.String }),
  paymentMethod: Schema.Struct({
    paymentMethodType: Schema.String,
    paymentMethodId: Schema.optionalKey(Schema.String),
  }),
  paymentNotifyUrl: Schema.String,
  env: Schema.optionalKey(Schema.Struct({ terminalType: Schema.String })),
});
type Pay = typeof Pay.Type;

const ByRequest = Schema.Struct({ paymentRequestId: Schema.String });

const Refund = Schema.Struct({ refundRequestId: Schema.String, paymentId: Schema.String, refundAmount: Amount });

const Consult = Schema.Struct({ authRedirectUrl: Schema.String, authState: Schema.String });

const ApplyToken = Schema.Struct({ authCode: Schema.String });

const Revoke = Schema.Struct({ accessToken: Schema.String });

const Json = Schema.fromJsonString(Schema.Json);

/** A time as Antom writes it, here in Singapore. */
const timeOf = (time: DateTime.Utc) =>
  `${String.slice(0, 19)(DateTime.formatIsoOffset(DateTime.setZoneOffset(time, 8 * 60 * 60 * 1000)))}+08:00`;

/** The smallest units that Antom writes as text. Nothing that cannot be read. */
const unitsOf = (value: string) => Option.getOrElse(Money.Amount.parse(value, 0), () => Money.Amount.zero);

/** An amount as people write it, such as `123.45` for 12345 cents. */
const decimalOf = ({ currency, value }: Amount) =>
  Money.Amount.format(
    unitsOf(value),
    Option.match(Schema.decodeOption(Domain.CurrencyCode)(currency), {
      onNone: () => 2,
      onSome: Money.usualDecimals,
    }),
  );

/** What Antom tells of a payment. */
const told = ({ amount, id, request, status }: Payment) => ({
  paymentRequestId: request,
  paymentId: id,
  paymentAmount: amount,
  paymentStatus: status,
});

const success = { resultCode: "SUCCESS", resultStatus: "S", resultMessage: "success" };

const failure = (resultCode: string, resultMessage: string) => ({
  result: { resultCode, resultStatus: "F", resultMessage },
});

const inconsistent = failure(
  "REPEAT_REQ_INCONSISTENT",
  "The amount or currency is different from the previous request.",
);
const notExisting = failure("ORDER_NOT_EXIST", "The order does not exist.");
const invalidToken = failure("INVALID_ACCESS_TOKEN", "The access token is expired, revoked, or does not exist.");

/** An endpoint whose parameters must have a shape, as Antom refuses others. */
const taking =
  <S extends Schema.Decoder<unknown>>(schema: S, handle: (parameters: S["Type"]) => Effect.Effect<Schema.Json>) =>
  (body: string) =>
    Option.match(Schema.decodeOption(Schema.fromJsonString(schema))(body), {
      onNone: () => Effect.succeed<Schema.Json>(failure("PARAM_ILLEGAL", "Illegal parameters exist.")),
      onSome: handle,
    });

export const make = Effect.gen(function* () {
  const { sign, verify } = yield* Signing.signing;
  const own = yield* Effect.orDie(Signing.privateKey(antomPrivateKey, "Antom's private key"));
  const merchants = yield* Effect.orDie(Signing.publicKey(merchantPublicKey, "The merchant's public key"));
  const random = yield* SecureRandom.SecureRandom;
  const state = yield* Ref.make<State>({ payments: [], authorizations: [] });

  /** The headers of what Antom sends, signed over the path, the client, the time and the text. */
  const signed = Effect.fnUntraced(function* (path: string, body: string, timed: "request-time" | "response-time") {
    const time = timeOf(yield* DateTime.now);
    const signature = yield* sign(own, Signing.content(path, clientId, time, body));
    return {
      "content-type": "application/json; charset=UTF-8",
      "client-id": clientId,
      [timed]: time,
      signature: Signing.header(signature),
    };
  });

  const reply = Effect.fnUntraced(function* (path: string, content: Schema.Json) {
    const body = yield* Effect.orDie(Schema.encodeEffect(Json)(content));
    return { headers: yield* signed(path, body, "response-time"), body } satisfies Reply;
  });

  /**
   * A new name of Antom, such as that of a payment. It is never given twice,
   * not even by another fake, as the demo plays Antom anew where its sample
   * was made, and wsctl takes a payment of the same name for the same one.
   */
  const made = Effect.fnUntraced(function* (prefix: string) {
    const bytes = yield* random.randomBytes(24);
    return `${prefix}${Array.join(
      Array.map(Array.fromIterable(bytes), (byte) => `${byte % 10}`),
      "",
    )}`;
  });

  const findPayment = (found: (payment: Payment) => boolean) =>
    Effect.map(Ref.get(state), ({ payments }) => Array.findFirst(payments, found));

  const changePayment = (request: string, f: (payment: Payment) => Payment) =>
    Ref.update(state, (now) => ({
      ...now,
      payments: Array.map(now.payments, (payment) => (payment.request === request ? f(payment) : payment)),
    }));

  const changeAuthorizations = (f: (authorization: Authorization) => Authorization) =>
    Ref.update(state, (now) => ({ ...now, authorizations: Array.map(now.authorizations, f) }));

  const isLive = (token: string) =>
    Effect.map(Ref.get(state), ({ authorizations }) =>
      Array.some(authorizations, (authorization) => authorization.token === token && !authorization.revoked),
    );

  /** What a cashier payment answers: in process, with Antom's page and, for a computer, the code to scan. */
  const waitingFor = Effect.fnUntraced(function* (payment: Payment, parameters: Pay) {
    const now = yield* DateTime.now;
    const code = payment.code ?? "";
    return {
      result: { resultCode: "PAYMENT_IN_PROCESS", resultStatus: "U", resultMessage: "payment in process" },
      paymentRequestId: payment.request,
      paymentId: payment.id,
      paymentAmount: payment.amount,
      paymentCreateTime: timeOf(now),
      normalUrl: `https://${host}/api/open/v1/ac/cashier/self/codevalue/checkout.htm?codeValue=${encodeURIComponent(code)}`,
      ...(parameters.env?.terminalType === "WEB"
        ? {
            orderCodeForm: {
              codeDetails: [
                { codeValue: code, displayType: "TEXT" },
                {
                  codeValue: `https://global.alipay.com/merchant/order/showQrImage.htm?code=${encodeURIComponent(code)}&picSize=M`,
                  displayType: "MIDDLEIMAGE",
                },
              ],
              expireTime: timeOf(DateTime.add(now, { minutes: 14 })),
            },
          }
        : {}),
    };
  });

  /** A cashier payment waits for the customer. A charge of a kept account is paid at once. */
  const pay = taking(
    Pay,
    Effect.fnUntraced(function* (parameters) {
      const { order, paymentAmount, paymentMethod, paymentNotifyUrl, paymentRequestId, productCode } = parameters;
      const charge = productCode === "AGREEMENT_PAYMENT";
      const known = yield* findPayment((payment) => payment.request === paymentRequestId);
      if (Option.isSome(known)) {
        if (known.value.amount.value !== paymentAmount.value) return inconsistent;
        return charge ? { result: success, ...told(known.value) } : yield* waitingFor(known.value, parameters);
      }
      if (charge && !(yield* isLive(paymentMethod.paymentMethodId ?? ""))) return invalidToken;
      const id = yield* made("2026");
      const payment: Payment = {
        request: paymentRequestId,
        id,
        amount: paymentAmount,
        description: order.orderDescription,
        notifyUrl: paymentNotifyUrl,
        code: charge ? null : `https://global.alipay.com/2810${id}`,
        status: charge ? "SUCCESS" : "PROCESSING",
        refunds: [],
      };
      yield* Ref.update(state, (now) => ({ ...now, payments: [payment, ...now.payments] }));
      return charge
        ? { result: success, ...told(payment), paymentTime: timeOf(yield* DateTime.now) }
        : yield* waitingFor(payment, parameters);
    }),
  );

  const inquiry = taking(
    ByRequest,
    Effect.fnUntraced(function* ({ paymentRequestId }) {
      const payment = yield* findPayment((known) => known.request === paymentRequestId);
      return Option.isNone(payment) ? notExisting : { result: success, ...told(payment.value) };
    }),
  );

  /** Cancels a payment, which pays back one that was paid. */
  const cancel = taking(
    ByRequest,
    Effect.fnUntraced(function* ({ paymentRequestId }) {
      const payment = yield* findPayment((known) => known.request === paymentRequestId);
      if (Option.isNone(payment)) return notExisting;
      if (payment.value.status === "CANCELLED") return failure("ORDER_STATUS_INVALID", "The order status is invalid.");
      yield* changePayment(paymentRequestId, (open) => ({ ...open, status: "CANCELLED" }));
      return { result: success, paymentRequestId, paymentId: payment.value.id };
    }),
  );

  const refund = taking(
    Refund,
    Effect.fnUntraced(function* ({ paymentId, refundAmount, refundRequestId }) {
      const payment = yield* findPayment((known) => known.id === paymentId);
      if (Option.isNone(payment)) return notExisting;
      const { amount, refunds, request, status } = payment.value;
      const now = timeOf(yield* DateTime.now);
      const answer = (refundId: string) => ({
        result: success,
        refundRequestId,
        refundId,
        paymentId,
        refundAmount,
        refundTime: now,
      });
      const repeated = Array.findFirst(refunds, (done) => done.request === refundRequestId);
      if (Option.isSome(repeated))
        return repeated.value.value === refundAmount.value ? answer(repeated.value.id) : inconsistent;
      if (status !== "SUCCESS") return failure("ORDER_STATUS_INVALID", "The order status is invalid.");
      const refunded = Money.Amount.sumAll(Array.map(refunds, (done) => unitsOf(done.value)));
      if (
        refundAmount.currency !== amount.currency ||
        Money.Amount.sum(refunded, unitsOf(refundAmount.value)) > unitsOf(amount.value)
      )
        return failure("REFUND_AMOUNT_EXCEED", "The total refund amount exceeds the payment amount.");
      const refundId = yield* made("2027");
      yield* changePayment(request, (paid) => ({
        ...paid,
        refunds: [...paid.refunds, { request: refundRequestId, id: refundId, value: refundAmount.value }],
      }));
      return answer(refundId);
    }),
  );

  const consult = taking(
    Consult,
    Effect.fnUntraced(function* ({ authRedirectUrl, authState }) {
      const authorization = { state: authState, redirect: authRedirectUrl, code: null, token: null, revoked: false };
      yield* Ref.update(state, (now) => ({ ...now, authorizations: [authorization, ...now.authorizations] }));
      return {
        result: success,
        normalUrl: `https://${host}/fake/authorize?authState=${encodeURIComponent(authState)}`,
      };
    }),
  );

  const applyToken = taking(
    ApplyToken,
    Effect.fnUntraced(function* ({ authCode }) {
      const { authorizations } = yield* Ref.get(state);
      const found = Array.findFirst(authorizations, ({ code }) => code === authCode);
      if (Option.isNone(found) || found.value.token !== null)
        return failure("INVALID_AUTHCODE", "The authorization code is invalid.");
      const token = yield* made("28100103_");
      yield* changeAuthorizations((authorization) =>
        authorization.code === authCode ? { ...authorization, token } : authorization,
      );
      return {
        result: success,
        accessToken: token,
        // Alipay's tokens last 92 years.
        accessTokenExpiryTime: timeOf(DateTime.add(yield* DateTime.now, { years: 92 })),
        userLoginId: "159****5620",
      };
    }),
  );

  const revoke = taking(
    Revoke,
    Effect.fnUntraced(function* ({ accessToken }) {
      if (!(yield* isLive(accessToken))) return invalidToken;
      yield* changeAuthorizations((authorization) =>
        authorization.token === accessToken ? { ...authorization, revoked: true } : authorization,
      );
      return { result: success };
    }),
  );

  const endpoints: Record.ReadonlyRecord<string, (body: string) => Effect.Effect<Schema.Json>> = {
    "/v1/payments/pay": pay,
    "/v1/payments/inquiryPayment": inquiry,
    "/v1/payments/cancel": cancel,
    "/v1/payments/refund": refund,
    "/v1/authorizations/consult": consult,
    "/v1/authorizations/applyToken": applyToken,
    "/v1/authorizations/revoke": revoke,
  };

  const answer = Effect.fn("AntomFake.answer")(function* ({ body, headers, method, url }: Received) {
    const path = url.pathname;
    if (method !== "POST" || url.host !== host || !String.startsWith(`${base}/`)(path))
      return { status: 404, body: null } satisfies Reply;
    const signature = Signing.signatureIn(headers["signature"]);
    const sender = headers["client-id"] ?? "";
    const content = Signing.content(path, sender, headers["request-time"] ?? "", body);
    if (Option.isNone(signature) || !(yield* verify(merchants, content, signature.value)))
      return yield* reply(
        path,
        failure(
          "INVALID_SIGNATURE",
          "The signature is not validated. The private key used to sign a request does not match the public key of Antom Dashboard.",
        ),
      );
    if (sender !== clientId) return yield* reply(path, failure("UNKNOWN_CLIENT", "The client is unknown."));
    const endpoint = endpoints[String.slice(base.length)(path)];
    if (endpoint === undefined) return yield* reply(path, failure("NO_INTERFACE_DEF", "API is not defined."));
    return yield* reply(path, yield* endpoint(body));
  });

  const notify = Effect.fn("AntomFake.notify")(function* (url: URL, content: Schema.Json) {
    const body = yield* Effect.orDie(Schema.encodeEffect(Json)(content));
    return {
      url,
      headers: Headers.fromInput(yield* signed(`${url.pathname}${url.search}`, body, "request-time")),
      body,
    } satisfies Gateway.Notification;
  });

  return {
    settings,
    answer,
    waiting: Effect.map(Ref.get(state), ({ payments }) =>
      Array.map(
        Array.filter(payments, ({ status }) => status === "PROCESSING"),
        ({ amount, code, description, request }) => ({
          trade: request,
          code,
          amount: decimalOf(amount),
          currency: amount.currency,
          subject: description,
        }),
      ),
    ),

    pay: Effect.fn("AntomFake.pay")(function* (request: string) {
      const payment = yield* findPayment((known) => known.request === request);
      if (Option.isNone(payment) || payment.value.status !== "PROCESSING")
        return yield* Effect.die(`No payment ${request} waits to be paid.`);
      yield* changePayment(request, (open) => ({ ...open, status: "SUCCESS" }));
      const now = timeOf(yield* DateTime.now);
      return yield* notify(new URL(payment.value.notifyUrl), {
        notifyType: "PAYMENT_RESULT",
        result: success,
        paymentRequestId: request,
        paymentId: payment.value.id,
        paymentAmount: payment.value.amount,
        paymentCreateTime: now,
        paymentTime: now,
        paymentMethodType: "ALIPAY_CN",
      });
    }),

    authorize: Effect.fn("AntomFake.authorize")(function* (page: URL) {
      const asked = page.searchParams.get("authState") ?? "";
      const { authorizations } = yield* Ref.get(state);
      const found = Array.findFirst(authorizations, (authorization) => authorization.state === asked);
      if (page.host !== host || Option.isNone(found)) return yield* Effect.die("No authorisation has this page.");
      const code = yield* made("28100113_");
      yield* changeAuthorizations((authorization) =>
        authorization.state === asked ? { ...authorization, code } : authorization,
      );
      const back = new URL(found.value.redirect);
      back.searchParams.set("authState", asked);
      back.searchParams.set("authCode", code);
      return back;
    }),

    notify,
  } satisfies Fake;
});
