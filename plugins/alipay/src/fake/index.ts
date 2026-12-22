/**
 * Alipay as its documentation describes it, for tests and for the demo. It
 * verifies what the plugin signs with the app's public key, signs what it
 * answers and notifies with a key of its own, and refuses what Alipay refuses
 * with Alipay's error codes.
 *
 * A trade of a page begins to exist when the browser opens its signed address
 * at Alipay, as the plugin sends the customer there: that request goes through
 * `answer` as well.
 */
import { type Gateway, Money } from "@nmnmcc/wsctl/plugin";
import type { Received, Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Effect, Option, Record, Ref, Schema, String } from "effect";
import type { Signature } from "effect/crypto";
import { Headers } from "effect/http";

import * as Signing from "../Signing.ts";
import { alipayPrivateKey, alipayPublicKey, appPrivateKey, appPublicKey } from "./keys.ts";

export interface Fake {
  /** The settings with which the module talks to this fake, keys included. */
  readonly settings: Schema.Json;
  /** What Alipay answers to a request of the module, or of the browser that the module sent to it. */
  readonly answer: (received: Received) => Effect.Effect<Reply>;
  /** The trades that wait to be paid, the latest first. Alipay shows its code on its own page. */
  readonly waiting: Effect.Effect<
    ReadonlyArray<{
      readonly trade: string;
      readonly code: string | null;
      readonly amount: string;
      readonly currency: string;
      readonly subject: string;
    }>
  >;
  /** Pays a trade as the customer would in Alipay's app, and gives the notification that Alipay then sends. */
  readonly pay: (trade: string) => Effect.Effect<Gateway.Notification>;
}

const appId = "9021000000000001";
const sellerId = "2088000000000001";
const buyerId = "2088000000000002";

/** The settings of the module for this fake, as the operator would enter them. */
export const settings = { appId, privateKey: appPrivateKey, alipayPublicKey, sellerId, sandbox: true };

type Status = "WAIT_BUYER_PAY" | "TRADE_SUCCESS" | "TRADE_CLOSED";

interface Trade {
  /** Ours, `out_trade_no`. */
  readonly number: string;
  /** Alipay's, `trade_no`. */
  readonly tradeNo: string;
  readonly amount: string;
  readonly subject: string;
  readonly notifyUrl: string;
  readonly status: Status;
  readonly refunds: ReadonlyArray<{ readonly request: string; readonly amount: string }>;
}

const Content = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

const inBeijing = (time: DateTime.DateTime): string =>
  String.replace(
    "T",
    " ",
  )(String.slice(0, 19)(DateTime.formatIsoOffset(DateTime.setZoneOffset(time, 8 * 60 * 60 * 1000))));

/** Fen in yuan as Alipay writes them, with two decimals. Nothing that cannot be read. */
const fen = (yuan: string) => Option.getOrElse(Money.Amount.parse(yuan, 2), () => Money.Amount.zero);
const yuanOf = (amount: Money.Amount.Amount) => Money.Amount.format(amount, 2);

const pages = ["alipay.trade.page.pay", "alipay.trade.wap.pay"];

export const make: Effect.Effect<Fake, never, Signature.Signature> = Effect.gen(function* () {
  const { sign, verify } = yield* Signing.signing;
  const own = yield* Effect.orDie(Signing.privateKey(alipayPrivateKey, "Alipay's private key"));
  const apps = yield* Effect.orDie(Signing.publicKey(appPublicKey, "The app public key"));
  const state = yield* Ref.make<{ readonly trades: ReadonlyArray<Trade>; readonly made: number }>({
    trades: [],
    made: 0,
  });

  /** An answer as Alipay gives it: signed over the text of its object, in which Alipay writes `/` as `\/`. */
  const reply = Effect.fnUntraced(function* (method: string, content: Record.ReadonlyRecord<string, string>) {
    const text = String.replaceAll("/", "\\/")(yield* Effect.orDie(Schema.encodeEffect(Content)(content)));
    const signature = yield* sign(own, text);
    return {
      headers: { "content-type": "application/json;charset=utf-8" },
      body: `{"${String.replaceAll(".", "_")(method)}_response":${text},"sign":"${signature}"}`,
    } satisfies Reply;
  });

  const failure = (method: string, code: string, msg: string, sub_code: string, sub_msg: string) =>
    reply(method, { code, msg, sub_code, sub_msg });

  const business = (method: string, sub_code: string, sub_msg: string) =>
    failure(method, "40004", "Business Failed", sub_code, sub_msg);

  const succeeded = (method: string, content: Record.ReadonlyRecord<string, string>) =>
    reply(method, { code: "10000", msg: "Success", ...content });

  const find = (number: string) =>
    Effect.map(Ref.get(state), ({ trades }) => Array.findFirst(trades, (trade) => trade.number === number));

  const change = (number: string, f: (trade: Trade) => Trade) =>
    Ref.update(state, ({ made, trades }) => ({
      made,
      trades: Array.map(trades, (trade) => (trade.number === number ? f(trade) : trade)),
    }));

  /** The page of a trade, which makes the trade if it is the first visit. */
  const opened = Effect.fnUntraced(function* (
    parameters: Record.ReadonlyRecord<string, string>,
    content: Record.ReadonlyRecord<string, string>,
  ) {
    const number = content["out_trade_no"] ?? "";
    const amount = content["total_amount"] ?? "";
    const known = yield* find(number);
    if (Option.isSome(known) && known.value.amount !== amount)
      return { status: 200, body: "ACQ.CONTEXT_INCONSISTENT: 交易信息被篡改" } satisfies Reply;
    if (Option.isNone(known))
      yield* Ref.update(state, ({ made, trades }) => ({
        made: made + 1,
        trades: [
          {
            number,
            tradeNo: `2026${String.padStart(24, "0")(`${made + 1}`)}`,
            amount,
            subject: content["subject"] ?? "",
            notifyUrl: parameters["notify_url"] ?? "",
            status: "WAIT_BUYER_PAY",
            refunds: [],
          } satisfies Trade,
          ...trades,
        ],
      }));
    return {
      status: 200,
      headers: { "content-type": "text/html;charset=utf-8" },
      body: "支付宝收银台",
    } satisfies Reply;
  });

  const query = Effect.fnUntraced(function* (method: string, content: Record.ReadonlyRecord<string, string>) {
    const trade = yield* find(content["out_trade_no"] ?? "");
    if (Option.isNone(trade)) return yield* business(method, "ACQ.TRADE_NOT_EXIST", "交易不存在");
    const { amount, number, status, tradeNo } = trade.value;
    return yield* succeeded(method, {
      trade_no: tradeNo,
      out_trade_no: number,
      trade_status: status,
      total_amount: amount,
      buyer_logon_id: "159****5620",
    });
  });

  const close = Effect.fnUntraced(function* (method: string, content: Record.ReadonlyRecord<string, string>) {
    const trade = yield* find(content["out_trade_no"] ?? "");
    if (Option.isNone(trade)) return yield* business(method, "ACQ.TRADE_NOT_EXIST", "交易不存在");
    if (trade.value.status !== "WAIT_BUYER_PAY")
      return yield* business(method, "ACQ.TRADE_STATUS_ERROR", "交易状态不合法");
    yield* change(trade.value.number, (open) => ({ ...open, status: "TRADE_CLOSED" }));
    return yield* succeeded(method, { trade_no: trade.value.tradeNo, out_trade_no: trade.value.number });
  });

  const byTradeNo = (tradeNo: string) =>
    Effect.map(Ref.get(state), ({ trades }) => Array.findFirst(trades, (trade) => trade.tradeNo === tradeNo));

  const refund = Effect.fnUntraced(function* (method: string, content: Record.ReadonlyRecord<string, string>) {
    const trade = yield* byTradeNo(content["trade_no"] ?? "");
    if (Option.isNone(trade)) return yield* business(method, "ACQ.TRADE_NOT_EXIST", "交易不存在");
    const { amount, number, refunds, status, tradeNo } = trade.value;
    const request = content["out_request_no"] ?? tradeNo;
    const asked = content["refund_amount"] ?? "";
    const refunded = Money.Amount.sumAll(Array.map(refunds, (done) => fen(done.amount)));
    const repeated = Array.findFirst(refunds, (done) => done.request === request);
    const answer = (fundChange: "Y" | "N", total: Money.Amount.Amount) =>
      succeeded(method, {
        trade_no: tradeNo,
        out_trade_no: number,
        buyer_logon_id: "159****5620",
        fund_change: fundChange,
        refund_fee: yuanOf(total),
      });
    if (Option.isSome(repeated)) {
      if (repeated.value.amount !== asked)
        return yield* business(method, "ACQ.DISCORDANT_REPEAT_REQUEST", "请求信息不一致");
      return yield* answer("N", refunded);
    }
    if (status !== "TRADE_SUCCESS") return yield* business(method, "ACQ.TRADE_STATUS_ERROR", "交易状态不合法");
    if (fen(asked) <= 0 || refunded + fen(asked) > fen(amount))
      return yield* business(method, "ACQ.REFUND_AMT_NOT_EQUAL_TOTAL", "退款金额超限");
    yield* change(number, (paid) => ({ ...paid, refunds: [...paid.refunds, { request, amount: asked }] }));
    return yield* answer("Y", Money.Amount.sum(refunded, fen(asked)));
  });

  const refundQuery = Effect.fnUntraced(function* (method: string, content: Record.ReadonlyRecord<string, string>) {
    const trade = yield* byTradeNo(content["trade_no"] ?? "");
    if (Option.isNone(trade)) return yield* business(method, "ACQ.TRADE_NOT_EXIST", "交易不存在");
    const request = content["out_request_no"] ?? "";
    const done = Array.findFirst(trade.value.refunds, (refunded) => refunded.request === request);
    // Without `refund_status` the refund was not received, or it failed.
    if (Option.isNone(done))
      return yield* succeeded(method, {
        trade_no: trade.value.tradeNo,
        out_trade_no: trade.value.number,
        out_request_no: request,
      });
    return yield* succeeded(method, {
      trade_no: trade.value.tradeNo,
      out_trade_no: trade.value.number,
      out_request_no: request,
      total_amount: trade.value.amount,
      refund_amount: done.value.amount,
      refund_status: "REFUND_SUCCESS",
    });
  });

  const answer = Effect.fn("AlipayFake.answer")(function* ({ body, url }: Received) {
    if (url.pathname !== "/gateway.do") return { status: 404, body: null } satisfies Reply;
    const parameters = Record.fromEntries([...url.searchParams, ...new URLSearchParams(body)]);
    const method = parameters["method"] ?? "";
    const signed = Record.filter(parameters, (value, name) => name !== "sign" && value !== "");
    if (!(yield* verify(apps, Signing.content(signed), parameters["sign"] ?? "")))
      return yield* failure(
        method,
        "40002",
        "Invalid Arguments",
        "isv.invalid-signature",
        "验签出错，建议检查签名字符串或签名私钥与应用公钥是否匹配",
      );
    if (parameters["app_id"] !== appId)
      return yield* failure(method, "40002", "Invalid Arguments", "isv.invalid-app-id", "无效的AppID参数");
    const content = Option.getOrElse(Schema.decodeUnknownOption(Content)(parameters["biz_content"]), () => ({}));
    if (Array.contains(pages, method)) return yield* opened(parameters, content);
    if (method === "alipay.trade.query") return yield* query(method, content);
    if (method === "alipay.trade.close") return yield* close(method, content);
    if (method === "alipay.trade.refund") return yield* refund(method, content);
    if (method === "alipay.trade.fastpay.refund.query") return yield* refundQuery(method, content);
    return yield* failure(method, "40002", "Invalid Arguments", "isv.invalid-method", "不存在的方法名");
  });

  const pay = Effect.fn("AlipayFake.pay")(function* (number: string) {
    const trade = yield* find(number);
    if (Option.isNone(trade) || trade.value.status !== "WAIT_BUYER_PAY")
      return yield* Effect.die(`No trade ${number} waits to be paid.`);
    yield* change(number, (open) => ({ ...open, status: "TRADE_SUCCESS" }));
    const now = inBeijing(yield* DateTime.now);
    const { amount, notifyUrl, subject, tradeNo } = trade.value;
    const fields = {
      gmt_create: now,
      charset: "utf-8",
      seller_id: sellerId,
      subject,
      buyer_id: buyerId,
      invoice_amount: amount,
      notify_id: `${tradeNo}0001`,
      fund_bill_list: `[{"amount":"${amount}","fundChannel":"ALIPAYACCOUNT"}]`,
      notify_type: "trade_status_sync",
      trade_status: "TRADE_SUCCESS",
      receipt_amount: amount,
      app_id: appId,
      buyer_pay_amount: amount,
      notify_time: now,
      point_amount: "0.00",
      total_amount: amount,
      out_trade_no: number,
      trade_no: tradeNo,
      auth_app_id: appId,
      gmt_payment: now,
      version: "1.0",
    };
    const signature = yield* sign(own, Signing.content(fields));
    return {
      url: new URL(notifyUrl),
      headers: Headers.fromInput({ "content-type": "application/x-www-form-urlencoded; charset=utf-8" }),
      body: new URLSearchParams({ ...fields, sign_type: "RSA2", sign: signature }).toString(),
    } satisfies Gateway.Notification;
  });

  return {
    settings,
    answer,
    waiting: Effect.map(Ref.get(state), ({ trades }) =>
      Array.map(
        Array.filter(trades, ({ status }) => status === "WAIT_BUYER_PAY"),
        ({ amount, number, subject }) => ({
          trade: number,
          code: null,
          amount,
          currency: "CNY",
          subject,
        }),
      ),
    ),
    pay,
  };
});
