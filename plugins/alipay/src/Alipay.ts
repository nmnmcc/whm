/**
 * Payments through Alipay for merchants in mainland China, in yuan, with
 * version 2 of the API of Alipay's open platform. A customer pays on a page of
 * Alipay: the one for computers, which shows Alipay's code and its sign-in, or
 * the one for telephones, which opens Alipay's app.
 *
 * Each checkout is a trade of its own, which the records of the plugin keep
 * with the payable that it pays. A new checkout closes the trades before it,
 * and a payment of any of them is still booked. Alipay signs its answers and
 * its notifications, and nothing that lacks its signature is believed. What
 * the browser brings back is not believed at all: Alipay is asked.
 */
import { Domain, Failure, Gateway, Http, Money, Records, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, DateTime, Effect, Option, Record, Redacted, Schema, String } from "effect";
import { SecureRandom } from "effect/crypto";
import { Hex } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import * as Signing from "./Signing.ts";

const addresses = {
  live: "https://openapi.alipay.com/gateway.do",
  sandbox: "https://openapi-sandbox.dl.alipaydev.com/gateway.do",
};

const yuan = Domain.CurrencyCode.make("CNY");

/** Alipay writes the times of Beijing, which keeps one offset all year. */
const beijing = 8 * 60 * 60 * 1000;

const inBeijing = (time: DateTime.DateTime): string =>
  String.replace("T", " ")(String.slice(0, 19)(DateTime.formatIsoOffset(DateTime.setZoneOffset(time, beijing))));

const fromBeijing = (text: string) => DateTime.make(`${String.replace(" ", "T")(text)}+08:00`);

/** How long a trade can be paid. */
const paying = { hours: 2 };

/**
 * Alipay sends a notification again for 25 hours until it is taken. One that
 * is older is not believed, though booking it again would be harmless.
 */
const believed = { days: 2 };

/** A trade of a checkout: what it pays, how much in yuan, and until when. */
const Trade = Schema.Struct({ payable: Gateway.PayableId, amount: Schema.String, expires: Schema.DateTimeUtc });

/** What every answer of Alipay says, and why it failed if it did. */
const Outcome = Schema.Struct({
  code: Schema.String,
  msg: Schema.String,
  sub_code: Schema.optionalKey(Schema.String),
  sub_msg: Schema.optionalKey(Schema.String),
});
type Outcome = typeof Outcome.Type;

const Signed = Schema.Struct({ sign: Schema.optionalKey(Schema.String) });

const Content = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

const Query = Schema.Struct({ trade_no: Schema.String, trade_status: Schema.String, total_amount: Schema.String });

const Refund = Schema.Struct({ fund_change: Schema.optionalKey(Schema.String) });

const RefundQuery = Schema.Struct({ refund_status: Schema.optionalKey(Schema.String) });

const Notice = Schema.Struct({
  app_id: Schema.String,
  seller_id: Schema.optionalKey(Schema.String),
  notify_time: Schema.String,
  out_trade_no: Schema.String,
  trade_no: Schema.String,
  trade_status: Schema.String,
  total_amount: Schema.String,
});

const success = "10000";

/** Only these are paid. Alipay sends `TRADE_SUCCESS` by default; `TRADE_FINISHED` follows where refunds end. */
const paid = ["TRADE_SUCCESS", "TRADE_FINISHED"];

/** What closing an older trade may answer when it is no longer open, or not opened yet. */
const notOpen = [
  "ACQ.TRADE_NOT_EXIST",
  "ACQ.TRADE_STATUS_ERROR",
  "ACQ.TRADE_HAS_SUCCESS",
  "ACQ.REASON_ILLEGAL_STATUS",
  "ACQ.REASON_TRADE_STATUS_INVALID",
];

/** Alipay is unavailable, its system failed, or it limits the calls: each may pass. */
const passes = ({ code, sub_code }: Outcome) => code === "20000" || code === "40005" || sub_code === "ACQ.SYSTEM_ERROR";

const failed = (outcome: Outcome) => {
  const { code, msg, sub_code, sub_msg } = outcome;
  if (sub_code === "isv.invalid-signature")
    return Failure.refused(
      "Alipay does not take the signature: the app private key does not belong to the app public key that Alipay has.",
    );
  const detail = sub_code === undefined ? `${msg} (${code})` : `${sub_msg ?? msg} (${sub_code})`;
  return passes(outcome) ? Failure.unreachable(detail) : Failure.refused(detail);
};

/** What an answer brings when it is a success, and its failure otherwise. */
const succeeded =
  <S extends Schema.Constraint>(schema: S) =>
  (answered: Http.Answer & { readonly outcome: Outcome }) =>
    answered.outcome.code === success ? Http.json(schema)(answered) : failed(answered.outcome);

/**
 * The text of an object in JSON as it arrived, which is what Alipay signs.
 * Parsing and writing it again could change it, such as `\/` into `/`.
 */
const objectAt = (text: string, key: string): Option.Option<string> =>
  Option.flatMap(String.indexOf(`"${key}":{`)(text), (named) => {
    const start = named + key.length + 3;
    let depth = 0;
    let quoted = false;
    for (let at = start; at < text.length; at += 1) {
      const character = text[at];
      if (quoted && character === "\\") at += 1;
      else if (character === '"') quoted = !quoted;
      else if (!quoted && character === "{") depth += 1;
      else if (!quoted && character === "}" && --depth === 0) return Option.some(String.slice(start, at + 1)(text));
    }
    return Option.none();
  });

/** A telephone gets Alipay's page for telephones, which opens its app. */
const isTelephone = ({ userAgent }: Gateway.Visitor) => /Mobi|Android/i.test(userAgent);

/** Alipay takes no `/`, `=` or `&` in the subject, and at most 256 characters. */
const subjectOf = (description: string) =>
  String.slice(0, 256)(String.trim(String.replace(/[/=&]/g, " ")(description)));

export const alipay = Gateway.make({
  settings: Schema.Struct({
    appId: Setting.Line,
    privateKey: Setting.SecretText,
    alipayPublicKey: Setting.Text,
    sellerId: Setting.Line,
    sandbox: Setting.Flag,
  }),
  means: "online",
  taken: { type: "text/plain", body: "success" },
  open: Effect.fnUntraced(function* ({ alipayPublicKey, appId, privateKey, sandbox, sellerId }) {
    const { verifying: client } = yield* Http.Http;
    const random = yield* SecureRandom.SecureRandom;
    const trades = yield* Records.typed(Trade);
    const payables = yield* Records.typed(Schema.Array(Schema.String));
    const { sign, verify } = yield* Signing.signing;
    const own = yield* Signing.privateKey(Redacted.value(privateKey), "The app private key");
    const alipays = yield* Signing.publicKey(alipayPublicKey, "Alipay's public key");
    const address = sandbox ? addresses.sandbox : addresses.live;

    /** The parameters of a request with their signature. What the method needs goes into `biz_content`. */
    const signed = Effect.fnUntraced(function* (
      method: string,
      content: Record.ReadonlyRecord<string, string>,
      others: Record.ReadonlyRecord<string, string> = {},
    ) {
      const parameters = {
        app_id: appId,
        method,
        format: "JSON",
        charset: "utf-8",
        sign_type: "RSA2",
        timestamp: inBeijing(yield* DateTime.now),
        version: "1.0",
        ...others,
        biz_content: yield* Effect.orDie(Schema.encodeEffect(Content)(content)),
      };
      return { ...parameters, sign: yield* sign(own, Signing.content(parameters)) };
    });

    /** Asks Alipay, and gives what it answered once its signature is verified, failed or not. */
    const ask = Effect.fn("Alipay.ask")(function* (method: string, content: Record.ReadonlyRecord<string, string>) {
      const { biz_content, ...common } = yield* signed(method, content);
      const answer = yield* Http.exchange(
        client,
        HttpClientRequest.post(address).pipe(
          HttpClientRequest.setUrlParams(common),
          HttpClientRequest.bodyUrlParams({ biz_content }),
        ),
      );
      if (!Http.isSuccess(answer)) return yield* Failure.unreachable(`Alipay answered with status ${answer.status}.`);
      const found = Option.orElse(objectAt(answer.text, `${String.replaceAll(".", "_")(method)}_response`), () =>
        objectAt(answer.text, "error_response"),
      );
      if (Option.isNone(found)) return yield* Failure.unreachable("Alipay's answer makes no sense.");
      const text = found.value;
      const outcome = yield* Http.json(Outcome)({ ...answer, text });
      const { sign: signature } = yield* Http.json(Signed)(answer);
      // A failure that is not signed can do no harm, as nothing is believed of it.
      if (signature === undefined)
        return outcome.code === success
          ? yield* Failure.refused("Alipay's answer bears no signature.")
          : yield* failed(outcome);
      if (!(yield* verify(alipays, text, signature)))
        return yield* Failure.refused("Alipay's answer does not match Alipay's public key, which must be another.");
      return { ...answer, text, outcome };
    });

    const tradeOf = (number: string) => Effect.orDie(trades.get(`trade/${number}`));

    /** The trades of a payable that may still be paid or told of, the latest first. */
    const tradesOf = Effect.fnUntraced(function* (payableId: Gateway.PayableId) {
      const numbers = Option.getOrElse(yield* Effect.orDie(payables.get(`payable/${payableId}`)), () => []);
      const found = yield* Effect.forEach(numbers, (number) =>
        Effect.map(
          tradeOf(number),
          Option.map((trade) => ({ number, ...trade })),
        ),
      );
      return Array.getSomes(found);
    });

    /** Whether a payment that Alipay names is that of a trade of ours, for what the trade asked. */
    const paymentOf = Effect.fnUntraced(function* (number: string, reference: string, total: string) {
      const trade = yield* tradeOf(number);
      if (Option.isNone(trade)) return [];
      const amount = yield* Money.fromDecimal(total, yuan, 2, "Alipay");
      const asked = yield* Money.fromDecimal(trade.value.amount, yuan, 2, "Alipay");
      if (amount.amount !== asked.amount)
        return yield* Failure.refused(`Alipay tells of ${total} yuan for a trade of ${trade.value.amount} yuan.`);
      const event: Gateway.Event = {
        _tag: "Paid",
        payableId: trade.value.payable,
        reference,
        amount,
        fee: null,
        kept: null,
      };
      return [event];
    });

    return {
      currencies: [yuan],

      // A trade that does not exist, told with a valid signature, proves both keys.
      trial: Effect.flatMap(random.randomBytes(16), (bytes) =>
        ask("alipay.trade.query", { out_trade_no: Hex.encode(bytes) }),
      ).pipe(
        Effect.flatMap(({ outcome }) =>
          outcome.code === success || outcome.sub_code === "ACQ.TRADE_NOT_EXIST" ? Effect.void : failed(outcome),
        ),
        Effect.withSpan("Alipay.trial"),
      ),

      checkout: Effect.fn("Alipay.checkout")(function* (payable: Gateway.Payable, visitor: Gateway.Visitor) {
        const { amount, cancelUrl, description, notifyUrl, payableId, returnUrl } = payable;
        if (amount.currency.code !== yuan) return yield* Failure.refused("Alipay takes only yuan.");
        const now = yield* DateTime.now;
        const before = yield* tradesOf(payableId);
        yield* Effect.forEach(
          Array.filter(before, ({ expires }) => DateTime.isGreaterThan(expires, now)),
          ({ number }) =>
            Effect.flatMap(ask("alipay.trade.close", { out_trade_no: number }), ({ outcome }) =>
              outcome.code === success || Array.contains(notOpen, outcome.sub_code) ? Effect.void : failed(outcome),
            ),
          { discard: true },
        );
        const number = Hex.encode(yield* random.randomBytes(16));
        const total = yield* Money.toDecimal(amount, 2);
        const expires = DateTime.add(now, paying);
        yield* Effect.orDie(trades.set(`trade/${number}`, { payable: payableId, amount: total, expires }));
        const recent = Array.filter(before, (trade) =>
          DateTime.isGreaterThan(DateTime.add(trade.expires, { days: 1 }), now),
        );
        yield* Effect.orDie(
          payables.set(`payable/${payableId}`, [number, ...Array.map(recent, (trade) => trade.number)]),
        );
        const content = {
          out_trade_no: number,
          total_amount: total,
          subject: subjectOf(description),
          time_expire: inBeijing(expires),
        };
        const page = isTelephone(visitor)
          ? signed(
              "alipay.trade.wap.pay",
              { ...content, product_code: "QUICK_WAP_WAY", quit_url: cancelUrl.href },
              {
                return_url: returnUrl.href,
                notify_url: notifyUrl.href,
              },
            )
          : signed(
              "alipay.trade.page.pay",
              { ...content, product_code: "FAST_INSTANT_TRADE_PAY" },
              {
                return_url: returnUrl.href,
                notify_url: notifyUrl.href,
              },
            );
        const url = new URL(address);
        url.search = new URLSearchParams(yield* page).toString();
        return { _tag: "Redirect", url } satisfies Gateway.Checkout;
      }),

      notified: Effect.fn("Alipay.notified")(function* ({ body }: Gateway.Notification) {
        const fields = Record.fromEntries([...new URLSearchParams(body)]);
        // Every field is signed, the empty ones too, but the signature and its type.
        const covered = Record.filter(fields, (_, name) => name !== "sign" && name !== "sign_type");
        if (!(yield* verify(alipays, Signing.content(covered), fields["sign"] ?? "")))
          return yield* Failure.refused("The notification does not bear Alipay's signature.");
        const notice = yield* Schema.decodeUnknownEffect(Notice)(fields).pipe(
          Effect.mapError(
            () => new Failure.ModuleError({ reason: "Unreachable", detail: "The notification makes no sense." }),
          ),
        );
        if (notice.app_id !== appId) return yield* Failure.refused(`The notification is for the app ${notice.app_id}.`);
        if (notice.seller_id !== undefined && notice.seller_id !== sellerId)
          return yield* Failure.refused(`The notification is for the account ${notice.seller_id}.`);
        const sent = fromBeijing(notice.notify_time);
        const now = yield* DateTime.now;
        if (Option.isNone(sent) || DateTime.isLessThan(DateTime.add(sent.value, believed), now))
          return yield* Failure.refused(`The notification was sent at ${notice.notify_time}, too long ago.`);
        if (!Array.contains(paid, notice.trade_status)) return [];
        return yield* paymentOf(notice.out_trade_no, notice.trade_no, notice.total_amount);
      }),

      // What Alipay puts on the way back is not believed: "支付结果必须以异步通知或查询接口返回为准".
      returned: Effect.fn("Alipay.returned")(function* (payable: Gateway.Payable) {
        const found = yield* Effect.forEach(
          yield* tradesOf(payable.payableId),
          Effect.fnUntraced(function* ({ number }) {
            const answered = yield* ask("alipay.trade.query", { out_trade_no: number });
            if (answered.outcome.sub_code === "ACQ.TRADE_NOT_EXIST") return [];
            const trade = yield* succeeded(Query)(answered);
            if (!Array.contains(paid, trade.trade_status)) return [];
            return yield* paymentOf(number, trade.trade_no, trade.total_amount);
          }),
        );
        return Array.flatten(found);
      }),

      // Only `fund_change` `Y` is a refund; a repeated one says `N`, and the refund query finds it done.
      refund: Effect.fn("Alipay.refund")(function* (payment: string, amount: Money.Money, key: string) {
        if (amount.currency.code !== yuan) return yield* Failure.refused("Alipay pays back only yuan.");
        const total = yield* Money.toDecimal(amount, 2);
        const refunded: ReadonlyArray<Gateway.Event> = [{ _tag: "Refunded", payment, reference: key, amount }];
        const { fund_change } = yield* succeeded(Refund)(
          yield* ask("alipay.trade.refund", { trade_no: payment, refund_amount: total, out_request_no: key }),
        );
        if (fund_change === "Y") return refunded;
        const { refund_status } = yield* succeeded(RefundQuery)(
          yield* ask("alipay.trade.fastpay.refund.query", { trade_no: payment, out_request_no: key }),
        );
        if (refund_status === "REFUND_SUCCESS") return refunded;
        // Alipay says no more of a refund that has not gone through. The same key repeats it without paying twice.
        return yield* Failure.unreachable("Alipay has not confirmed the refund. Trying it again repeats it safely.");
      }),
    };
  }),
});
