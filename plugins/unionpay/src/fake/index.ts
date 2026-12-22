/**
 * UnionPay's 全渠道 as its documentation describes it, for tests and the demo.
 * It knows one merchant, takes only what that merchant signed, keeps trades and
 * refunds, and signs what it says with a certificate of its own authority. A
 * module believes it if it is made with `authorities`.
 */
import { Certificates, type Gateway, Money } from "@nmnmcc/wsctl/plugin";
import type { Received, Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Option, pipe, Record, Ref, type Schema, String } from "effect";
import { type Digest, KeyFormat, type Signature } from "effect/crypto";
import { Headers } from "effect/http";

import type { Authorities } from "../Authorities.ts";
import { type Fields, isSignedBy, rsa, sign } from "../Messages.ts";
import { merchantCertificate, merchantKey, middle, root, unionpayCertificate, unionpayKey } from "./keys.ts";

/** The test merchant of UnionPay's SDK. */
export const merchantNumber = "777290058110048";

/** The settings with which the module talks to the fake. */
export const settings = {
  merchantNumber,
  signingKey: merchantKey,
  signingCertificate: merchantCertificate,
  sandbox: true,
  qrCode: false,
};

/** The fake's authority, which it uses in both environments. */
export const authorities: Authorities = { production: { root, middle }, test: { root, middle } };

export interface Fake {
  /** The settings with which the module talks to this fake, keys included. */
  readonly settings: Schema.Json;
  /** What UnionPay answers to a request of the module. */
  readonly answer: (received: Received) => Effect.Effect<Reply>;
  /** The trades that wait to be paid, the latest first. `code` is what a `Scan` shows, if the trade has one. */
  readonly waiting: Effect.Effect<
    ReadonlyArray<{
      readonly trade: string;
      readonly code: string | null;
      readonly amount: string;
      readonly currency: string;
      readonly subject: string;
    }>
  >;
  /** Pays a trade as the customer does on UnionPay's page or with 云闪付, and gives UnionPay's notification of it. */
  readonly pay: (trade: string) => Effect.Effect<Gateway.Notification>;
  /**
   * Ends a refund that UnionPay took, as it does some time later, and gives
   * its notification: the money went back, or the refund failed.
   */
  readonly settle: (refund: string, succeeded: boolean) => Effect.Effect<Gateway.Notification>;
}

/** A trade or a refund, as the merchant asked for it. */
interface Order {
  readonly asked: Fields;
  readonly queryId: string;
  readonly code: string | null;
  readonly state: "waiting" | "done" | "failed";
  /** Of a payment, what refunds that have not failed take back. */
  readonly refunded: number;
}

const paths = {
  front: "/gateway/api/frontTransReq.do",
  back: "/gateway/api/backTransReq.do",
  query: "/gateway/api/queryTrans.do",
};

/** What UnionPay repeats of a request in its answer. */
const echoed = [
  "version",
  "encoding",
  "signMethod",
  "txnType",
  "txnSubType",
  "bizType",
  "accessType",
  "merId",
  "orderId",
  "txnTime",
  "reqReserved",
];

const field = (fields: Fields, name: string) => fields[name] ?? "";

const Fen = /^\d{1,12}$/;

const fenOf = (order: Order) => globalThis.Number(field(order.asked, "txnAmt"));

/** UnionPay's answers are not encoded. */
const raw = (fields: Fields) =>
  pipe(
    Record.toEntries(fields),
    Array.map(([name, value]) => `${name}=${value}`),
    Array.join("&"),
  );

/** How an order went, as a query tells it. */
const outcomes = {
  waiting: { origRespCode: "05", origRespMsg: "交易已受理" },
  done: { origRespCode: "00", origRespMsg: "成功[0000000]" },
  failed: { origRespCode: "01", origRespMsg: "交易失败" },
};

const text = (body: string): Reply => ({ headers: { "content-type": "text/html;charset=UTF-8" }, body });

export const make: Effect.Effect<Fake, never, Digest.Digest | Signature.Signature> = Effect.gen(function* () {
  const crypto = yield* Effect.context<Digest.Digest | Signature.Signature>();
  const ownKey = yield* Effect.orDie(KeyFormat.decodePrivate(KeyFormat.pem(KeyFormat.pkcs8), rsa, unionpayKey));
  const merchant = yield* Certificates.read(merchantCertificate);
  const merchantsKey = yield* Effect.flatMap(Certificates.keyOf(merchant), Effect.fromOption);
  const orders = yield* Ref.make<ReadonlyArray<Order>>([]);

  const signed = (fields: Fields) =>
    Effect.provideContext(sign(ownKey, { ...fields, signPubKeyCert: unionpayCertificate }), crypto);

  /** An answer to a request, which repeats it. */
  const reply = (asked: Fields, respCode: string, respMsg: string, more: Fields = {}) =>
    Effect.map(
      signed({ ...Record.filter(asked, (_, name) => Array.contains(echoed, name)), respCode, respMsg, ...more }),
      (fields) => text(raw(fields)),
    );

  const isMerchants = (asked: Fields) =>
    field(asked, "merId") === merchantNumber && field(asked, "certId") === merchant.serialNumber
      ? Effect.provideContext(isSignedBy(merchantsKey, asked), crypto)
      : Effect.succeed(false);

  const find = (predicate: (order: Order) => boolean) => Effect.map(Ref.get(orders), Array.findFirst(predicate));

  const sameAs = (asked: Fields) => (order: Order) =>
    field(order.asked, "orderId") === field(asked, "orderId") &&
    field(order.asked, "txnTime") === field(asked, "txnTime");

  /** Takes a new trade or refund. UnionPay knows each by `merId`, `orderId` and `txnTime`. */
  const take = Effect.fnUntraced(function* (asked: Fields, code: (queryId: string) => string | null) {
    const before = yield* Ref.get(orders);
    const queryId = String.padStart(21, "0")(`${before.length + 1}`);
    const order: Order = { asked, queryId, code: code(queryId), state: "waiting", refunded: 0 };
    yield* Ref.set(orders, [...before, order]);
    return order;
  });

  const update = (queryId: string, change: (order: Order) => Order) =>
    Ref.update(
      orders,
      Array.map((order) => (order.queryId === queryId ? change(order) : order)),
    );

  /** A payment by the browser on UnionPay's page, or of a code. The demo plays the page from `waiting`. */
  const consume = Effect.fnUntraced(function* (asked: Fields, code: (queryId: string) => string | null) {
    if (!Fen.test(field(asked, "txnAmt")) || field(asked, "txnAmt") === "0")
      return yield* reply(asked, "10", "报文格式错误");
    if (Option.isSome(yield* find(sameAs(asked)))) return yield* reply(asked, "12", "重复交易");
    const order = yield* take(asked, code);
    return yield* reply(asked, "00", "成功[0000000]", order.code === null ? {} : { qrCode: order.code });
  });

  const takeBack = Effect.fnUntraced(function* (asked: Fields) {
    if (Option.isSome(yield* find(sameAs(asked)))) return yield* reply(asked, "12", "重复交易");
    const payment = yield* find(
      (order) =>
        order.queryId === field(asked, "origQryId") && field(order.asked, "txnType") === "01" && order.state === "done",
    );
    if (Option.isNone(payment)) return yield* reply(asked, "35", "原交易不存在或状态不正确");
    const amount = field(asked, "txnAmt");
    const left = fenOf(payment.value) - payment.value.refunded;
    if (!Fen.test(amount) || amount === "0" || globalThis.Number(amount) > left)
      return yield* reply(asked, "33", "交易金额超限");
    yield* update(payment.value.queryId, (order) => ({
      ...order,
      refunded: order.refunded + globalThis.Number(amount),
    }));
    yield* take(asked, () => null);
    return yield* reply(asked, "00", "成功[0000000]");
  });

  /** What UnionPay knows of an order. One that is not paid yet it does not know. */
  const query = Effect.fnUntraced(function* (asked: Fields) {
    const found = yield* find(sameAs(asked));
    const known = Option.filter(found, (order) => field(order.asked, "txnType") === "04" || order.state !== "waiting");
    if (Option.isNone(known)) return yield* reply(asked, "34", "查无此交易");
    const { asked: original, queryId, state } = known.value;
    return yield* reply(asked, "00", "成功[0000000]", {
      ...outcomes[state],
      queryId,
      txnAmt: field(original, "txnAmt"),
      currencyCode: "156",
    });
  });

  /** UnionPay's notification of an order, posted to the address that it named. */
  const notification = Effect.fnUntraced(function* (order: Order, respCode: string, respMsg: string) {
    const { asked, queryId } = order;
    const told = yield* signed({
      ...Record.filter(asked, (_, name) => Array.contains([...echoed, "txnAmt", "currencyCode", "origQryId"], name)),
      respCode,
      respMsg,
      queryId,
    });
    return {
      url: new URL(field(asked, "backUrl")),
      headers: Headers.fromInput({ "content-type": "application/x-www-form-urlencoded" }),
      body: new URLSearchParams(told).toString(),
    } satisfies Gateway.Notification;
  });

  const waitingOne = (kind: string, orderId: string) =>
    Effect.flatMap(
      find(
        (order) =>
          field(order.asked, "txnType") === kind &&
          field(order.asked, "orderId") === orderId &&
          order.state === "waiting",
      ),
      Option.match({
        onNone: () => Effect.die(`The fake waits for no such order: ${orderId}.`),
        onSome: Effect.succeed,
      }),
    );

  return {
    settings,

    answer: Effect.fnUntraced(function* ({ body, url }: Received) {
      const asked: Fields = Record.fromEntries(new URLSearchParams(body));
      const known = Record.has(asked, "version") && Record.has(asked, "txnType") && Record.has(asked, "signature");
      if (!known) return text("Invalid request.");
      if (!(yield* isMerchants(asked))) return yield* reply(asked, "11", "[9100004]Signature verification failed");
      const kind = `${url.pathname} ${field(asked, "txnType")}${field(asked, "txnSubType")}`;
      if (kind === `${paths.front} 0101`) return yield* consume(asked, () => null);
      if (kind === `${paths.back} 0107`)
        return yield* consume(asked, (queryId) => `https://qr.unionpay.example/${queryId}`);
      if (kind === `${paths.back} 0400`) return yield* takeBack(asked);
      if (kind === `${paths.query} 0000`) return yield* query(asked);
      return text("Invalid request URI.");
    }),

    waiting: Effect.map(Ref.get(orders), (all) =>
      pipe(
        all,
        Array.filter((order) => field(order.asked, "txnType") === "01" && order.state === "waiting"),
        Array.reverse,
        Array.map((order) => ({
          trade: field(order.asked, "orderId"),
          code: order.code,
          amount: Money.Amount.format(Money.Amount.Amount.make(fenOf(order)), 2),
          currency: "CNY",
          // UnionPay is told no description of what is paid.
          subject: "",
        })),
      ),
    ),

    pay: Effect.fnUntraced(function* (trade: string) {
      const order = yield* waitingOne("01", trade);
      yield* update(order.queryId, (paid) => ({ ...paid, state: "done" }));
      return yield* notification(order, "00", "成功[0000000]");
    }),

    settle: Effect.fnUntraced(function* (refund: string, succeeded: boolean) {
      const order = yield* waitingOne("04", refund);
      yield* update(order.queryId, (taken) => ({ ...taken, state: succeeded ? "done" : "failed" }));
      if (!succeeded) {
        // What did not go back may be refunded again.
        const back = fenOf(order);
        const payment = yield* find((paid) => paid.queryId === field(order.asked, "origQryId"));
        yield* Option.match(payment, {
          onNone: () => Effect.void,
          onSome: ({ queryId }) => update(queryId, (paid) => ({ ...paid, refunded: paid.refunded - back })),
        });
      }
      return yield* succeeded ? notification(order, "00", "成功[0000000]") : notification(order, "01", "交易失败");
    }),
  };
}).pipe(Effect.orDie);
