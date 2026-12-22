/**
 * What WeChat Pay does alike in mainland China and outside it: where a
 * customer pays, how trades are kept, closed and asked about, what
 * notifications report, and how money is paid back. Each region says how it
 * names its requests and fields.
 */
import { type Domain, Failure, Gateway, Http, Money, Plugin } from "@nmnmcc/wsctl/plugin";
import { Array, DateTime, Effect, Option, Schema, String } from "effect";
import { Digest } from "effect/crypto";

import * as ApiV3 from "./ApiV3.ts";
import { texts } from "./texts.ts";
import * as Trades from "./Trades.ts";

/** A trade as WeChat Pay tells of it, in the words of both regions. Only a paid one has a reference and an amount. */
export interface Told {
  /** Whose it is: the merchant, or the institution and its sub-merchant. */
  readonly merchant: string;
  readonly number: string;
  readonly state: string;
  readonly reference: string | undefined;
  readonly total: Money.Amount.Amount | undefined;
  readonly currency: Domain.CurrencyCode | undefined;
}

/** A refund as WeChat Pay tells of it. */
export interface Refunded {
  readonly merchant: string;
  readonly payment: string;
  readonly reference: string;
  /** `SUCCESS`, `PROCESSING`, `ABNORMAL` or `CLOSED`. */
  readonly status: string;
  readonly amount: Money.Amount.Amount;
  readonly currency: Domain.CurrencyCode;
}

/** What a region needs to ask for a trade. */
export interface Order {
  readonly trade: Trades.Trade;
  readonly description: string;
  /** In the time of Beijing, as WeChat Pay writes it. */
  readonly expires: string;
  /** For the browser of a telephone, from its address; otherwise to be scanned. */
  readonly ip: Option.Option<string>;
}

/** What a region needs to pay money back. */
export interface Refund {
  readonly payment: string;
  /** Repeating it pays back once. */
  readonly number: string;
  readonly amount: Money.Amount.Amount;
  /** That of the whole payment, which WeChat Pay wants to see. */
  readonly total: Money.Amount.Amount;
  readonly currency: Domain.CurrencyCode;
  readonly notifyUrl: Option.Option<string>;
}

type Effectful<A> = Effect.Effect<A, Failure.ModuleError>;

/** How a region names its requests and fields. */
export interface Region {
  readonly module: string;
  /** As `Told` names whose a trade is. */
  readonly merchant: string;
  readonly currency: Domain.CurrencyCode;
  /** Whether telephones may go on to WeChat, which needs an approval of WeChat Pay. */
  readonly h5: boolean;
  readonly api: ApiV3.Api;
  /** Asks for a trade, and answers the code to scan or the page to go on to. */
  readonly order: (order: Order) => Effectful<string>;
  /** Whether a trade was closed. */
  readonly close: (number: string) => Effectful<boolean>;
  readonly query: (by: "out-trade-no" | "id", number: string) => Effectful<ApiV3.Answer>;
  /** Reads a trade from an answer or a notification. */
  readonly told: (text: string) => Effectful<Told>;
  readonly refund: (refund: Refund) => Effectful<Refunded>;
  /** Reads a refund from a notification. */
  readonly refunded: (text: string) => Effectful<Refunded>;
}

/** How long a code may be scanned, as long as WeChat Pay keeps it. */
const valid = { hours: 2 } as const;

const beijing = 8 * 60 * 60 * 1000;

/** RFC 3339 in the time of Beijing, without fractions of a second. */
const expiry = (moment: DateTime.Utc): string =>
  String.replace(/\.\d+/, "")(DateTime.formatIsoOffset(DateTime.setZoneOffset(moment, beijing)));

/** WeChat Pay takes up to 127 characters, of those that UTF-8 writes in three bytes or fewer. */
const described = (description: string): string =>
  Array.join(Array.take(Array.fromIterable(String.replace(/[\u{10000}-\u{10FFFF}]/gu, "")(description)), 127), "");

/** WeChat's own browser has neither H5 payment nor a way to scan what it shows. */
const inWeChat = ({ userAgent }: Gateway.Visitor): boolean => /MicroMessenger/i.test(userAgent);

const onTelephone = ({ userAgent }: Gateway.Visitor): boolean => /Mobi|Android/.test(userAgent);

const say = (pick: (words: Plugin.Partly<(typeof texts)["en"]["customers"]>) => string | undefined) =>
  Plugin.translated(texts, ({ customers }) => (customers === undefined ? undefined : pick(customers)));

/** WeChat Pay names payments with digits; anything else is not one of its payments. */
const Reference = Schema.String.check(Schema.isPattern(/^\w{1,32}$/));

const paid = new Set(["SUCCESS", "REFUND"]);
const ended = new Set(["CLOSED", "REVOKED", "PAYERROR"]);

const inUnits = (amount: Money.Amount.Amount, currency: Domain.CurrencyCode): Money.Money =>
  Money.fromUnits(amount, currency, Money.usualDecimals(currency));

const reported = ({ amount, currency, payment, reference, status }: Refunded): ReadonlyArray<Gateway.Event> =>
  status === "SUCCESS"
    ? [{ _tag: "Refunded", payment, reference, amount: inUnits(amount, currency) }]
    : status === "ABNORMAL" || status === "CLOSED"
      ? [{ _tag: "RefundFailed", payment, reference, reason: status }]
      : [];

export const make = Effect.fnUntraced(function* (region: Region) {
  const trades = yield* Trades.make(region.module);
  const digests = yield* Digest.Digest;

  const ours = <A extends { readonly merchant: string }>(told: A) =>
    told.merchant === region.merchant
      ? Effect.succeed(told)
      : Failure.refused(`WeChat Pay tells of merchant ${told.merchant}, not of this one.`);

  /** A trade as WeChat Pay knows it, if it does. */
  const asked = (by: "out-trade-no" | "id", number: string) =>
    Effect.gen(function* () {
      const answer = yield* region.query(by, number);
      if (answer.verified && answer.status === 404 && ApiV3.codeOf(answer) === "ORDER_NOT_EXIST")
        return Option.none<Told>();
      if (!Http.isSuccess(answer)) return yield* ApiV3.failed(answer);
      return Option.some(yield* region.told(answer.text));
    });

  /** A paid trade of this plugin, with the amount that was asked. */
  const booked = (told: Told) =>
    Effect.gen(function* () {
      yield* ours(told);
      const trade = yield* trades.find(told.number);
      if (Option.isNone(trade)) return yield* Failure.refused(`Trade ${told.number} is not one of wsctl.`);
      const { currency, reference, total } = told;
      if (reference === undefined || total === undefined || currency === undefined) {
        return yield* Failure.unreachable(`WeChat Pay tells of paid trade ${told.number} without its amount.`);
      }
      const { amount, payableId } = trade.value;
      if (total !== amount || currency !== trade.value.currency) {
        return yield* Failure.refused(
          `Trade ${told.number} was paid with ${total} ${currency}, not ${amount} ${trade.value.currency} in the smallest unit.`,
        );
      }
      yield* trades.settle(trade.value);
      return [
        { _tag: "Paid", payableId, reference, amount: inUnits(total, currency), fee: null, kept: null },
      ] satisfies ReadonlyArray<Gateway.Event>;
    });

  const followed = (trade: Trades.Trade) =>
    Effect.gen(function* () {
      const told = yield* asked("out-trade-no", trade.number);
      if (Option.isNone(told)) return yield* Effect.as(trades.drop(trade), []);
      if (paid.has(told.value.state)) return yield* booked(told.value);
      if (ended.has(told.value.state)) yield* trades.drop(trade);
      return [];
    });

  /** An older trade is closed, so that it cannot be paid as well. One that is paid, or too new to close, stays. */
  const closed = (trade: Trades.Trade) =>
    Effect.flatMap(
      Effect.orElseSucceed(region.close(trade.number), () => false),
      (isClosed) => (isClosed ? trades.drop(trade) : Effect.void),
    );

  const checkout = (payable: Gateway.Payable, visitor: Gateway.Visitor) =>
    Effect.gen(function* () {
      if (inWeChat(visitor)) return { _tag: "Instructions", text: say((words) => words.inWeChat) } as const;
      if (payable.amount.currency.code !== region.currency) {
        return yield* Failure.refused(`WeChat Pay takes ${region.currency} here, not ${payable.amount.currency.code}.`);
      }
      const amount = yield* Money.toUnits(payable.amount, Money.usualDecimals(region.currency));
      yield* Effect.forEach(yield* trades.open(payable.payableId), closed, { discard: true });
      const trade = yield* trades.begin({
        payableId: payable.payableId,
        amount,
        currency: region.currency,
        notifyUrl: payable.notifyUrl.href,
      });
      const expiresAt = DateTime.add(yield* DateTime.now, valid);
      const order = { trade, description: described(payable.description), expires: expiry(expiresAt) };
      const telephone = onTelephone(visitor);
      if (telephone && region.h5) {
        const page = yield* region.order({ ...order, ip: Option.some(visitor.ip) });
        // WeChat Pay sends the browser back here, to an address of the domain that it approved for H5 payment.
        const url = yield* Schema.decodeEffect(Gateway.Page)(
          `${page}&redirect_url=${encodeURIComponent(payable.returnUrl.href)}`,
        ).pipe(Effect.catch(() => Failure.unreachable("WeChat Pay sent a page that cannot be visited.")));
        return { _tag: "Redirect", url } as const;
      }
      const code = yield* region.order({ ...order, ip: Option.none() });
      return {
        _tag: "Scan",
        code,
        text: say(({ elsewhere, scan }) => (telephone ? elsewhere : scan)),
        expiresAt,
      } as const;
    });

  const notified = (notification: Gateway.Notification) =>
    Effect.gen(function* () {
      const { event, text } = yield* region.api.notified(notification);
      if (event === "TRANSACTION.SUCCESS") return yield* Effect.flatMap(region.told(text), booked);
      if (String.startsWith("REFUND.")(event)) return reported(yield* Effect.flatMap(region.refunded(text), ours));
      return [];
    });

  const returned = (payable: Gateway.Payable) =>
    Effect.flatMap(trades.open(payable.payableId), (open) =>
      Effect.map(Effect.forEach(open, followed), (events) => events.flat()),
    );

  const refund = (payment: string, amount: Money.Money, key: string) =>
    Effect.gen(function* () {
      const reference = yield* Gateway.named(Reference, payment);
      const told = yield* asked("id", reference);
      if (Option.isNone(told)) return yield* Failure.refused(`WeChat Pay knows no payment ${payment}.`);
      const { currency, number, total } = told.value;
      if (total === undefined || currency === undefined) {
        return yield* Failure.refused(`Payment ${payment} has not been paid.`);
      }
      if (amount.currency.code !== currency)
        return yield* Failure.refused(`Payment ${payment} was made in ${currency}.`);
      const trade = yield* trades.find(number);
      return reported(
        yield* region.refund({
          payment: reference,
          // The key of a refund is longer than WeChat Pay takes, and has characters that it does not take.
          number: yield* digests.digestHex(Digest.sha256, new TextEncoder().encode(key)),
          amount: yield* Money.toUnits(amount, Money.usualDecimals(currency)),
          total,
          currency,
          notifyUrl: Option.map(trade, ({ notifyUrl }) => notifyUrl),
        }),
      );
    });

  /** Asks for a trade that does not exist: WeChat Pay signs its answer only if the signature of the request was right. */
  const trial = Effect.flatMap(
    Effect.flatMap(trades.fresh, (number) => region.query("out-trade-no", number)),
    (answer): Effect.Effect<void, Failure.ModuleError> =>
      answer.verified
        ? Effect.void
        : answer.status === 401
          ? Failure.refused(
              "WeChat Pay does not take the signature: the merchant ID, the serial number of the API certificate or its private key is wrong.",
            )
          : ApiV3.isSigned(answer.headers)
            ? Failure.refused(
                "The signature of WeChat Pay does not match: the WeChat Pay public key, its ID or the APIv3 key is wrong.",
              )
            : ApiV3.failed(answer),
  );

  return {
    currencies: [region.currency],
    trial,
    checkout,
    notified,
    returned,
    refund,
  } satisfies Gateway.Gateway;
});
