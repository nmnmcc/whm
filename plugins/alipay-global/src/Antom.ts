/**
 * Payments with Alipay for merchants outside mainland China, through Antom,
 * the service of Ant Group for them. A customer on a computer scans Alipay's
 * code on the page of the invoice; one on a telephone goes to Antom's page,
 * which opens Alipay. Customers in Hong Kong pay with AlipayHK. The money is
 * settled in the currency of the merchant's contract, the only one that the
 * module takes.
 *
 * With the setting to keep accounts, a customer authorises auto debit once in
 * Alipay, and renewals are then charged to the account without them.
 *
 * Each checkout is a payment request of its own, which the plugin keeps in
 * its table with the payable that it pays. A new checkout cancels those
 * before it that still wait, and a payment of any of them is still booked.
 * Antom signs its answers and its notifications, the latter over the path at
 * which they arrive, and nothing that lacks its signature is believed.
 */
import { Domain, Failure, Gateway, Http, Money, Plugin, Setting, Tables } from "@nmnmcc/wsctl/plugin";
import { and, desc, eq, gt } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Redacted, Schema, String } from "effect";
import { SecureRandom } from "effect/crypto";
import { Hex } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import * as Signing from "./Signing.ts";
import { charges, refunds, trades } from "./Tables.ts";
import { texts } from "./texts.ts";

/** Where Antom keeps the account. Merchants in the United States have a host of their own in North America. */
const hosts = {
  asia: "https://open-sea-global.alipay.com",
  northAmerica: "https://open-na-global.alipay.com",
  unitedStates: "https://open.antglobal-us.com",
  europe: "https://open-de-global.alipay.com",
};

/** The pages of Antom in the languages of wsctl. Antom writes traditional Chinese only as in Hong Kong. */
const locales: { readonly [L in Domain.Language]: string } = {
  en: "en_US",
  de: "de_DE",
  fr: "fr_FR",
  "pt-BR": "pt_BR",
  ja: "ja_JP",
  "zh-Hans": "zh_CN",
  "zh-Hant": "zh_HK",
};

/** Customers in Hong Kong have AlipayHK, the others the Alipay of the mainland. */
const wallets = {
  ALIPAY_CN: { name: "Alipay", scan: Plugin.translated(texts, ({ scan }) => scan?.alipay) },
  ALIPAY_HK: { name: "AlipayHK", scan: Plugin.translated(texts, ({ scan }) => scan?.alipayHk) },
};

const walletOf = ({ country }: Gateway.Holder) => (country === "HK" ? "ALIPAY_HK" : "ALIPAY_CN");

/** Antom's default: a cashier payment can be paid for 14 minutes. */
const paying = { minutes: 14 };

/**
 * Antom says that a payment can usually be paid for 14 minutes, so one is
 * asked about for an hour more before it is believed to be over.
 */
const isOpen =
  (now: DateTime.Utc) =>
  ({ expires }: { readonly expires: DateTime.Utc }) =>
    DateTime.isGreaterThan(DateTime.add(expires, { hours: 1 }), now);

/**
 * Antom sends a notification again for a day until it is taken. One that is
 * older is not believed, though booking it again would be harmless.
 */
const believed = { days: 2 };

/** What Antom answers when it takes a notification. */
const takenBody = '{"result":{"resultCode":"SUCCESS","resultStatus":"S","resultMessage":"success"}}';

/** `S` for success, `F` for a failure, `U` for one that may pass or is not over. */
const Outcome = Schema.Struct({ resultCode: Schema.String, resultStatus: Schema.String, resultMessage: Schema.String });
type Outcome = typeof Outcome.Type;

const Amount = Schema.Struct({ currency: Schema.String, value: Schema.String });
type Amount = typeof Amount.Type;

const Answered = Schema.Struct({ result: Outcome });

const Created = Schema.Struct({
  normalUrl: Schema.optionalKey(Schema.String),
  orderCodeForm: Schema.optionalKey(
    Schema.Struct({
      expireTime: Schema.String,
      codeDetails: Schema.Array(Schema.Struct({ codeValue: Schema.String, displayType: Schema.String })),
    }),
  ),
});

const Inquired = Schema.Struct({
  paymentStatus: Schema.optionalKey(Schema.String),
  paymentId: Schema.optionalKey(Schema.String),
  paymentAmount: Schema.optionalKey(Amount),
});

const Charged = Schema.Struct({ paymentId: Schema.String, paymentAmount: Amount });

const Consulted = Schema.Struct({
  normalUrl: Schema.optionalKey(Schema.String),
  applinkUrl: Schema.optionalKey(Schema.String),
});

const Token = Schema.Struct({
  accessToken: Schema.String,
  accessTokenExpiryTime: Schema.optionalKey(Schema.String),
  userLoginId: Schema.optionalKey(Schema.String),
});

/** What a notification is about. */
const Kind = Schema.Struct({
  notifyType: Schema.optionalKey(Schema.String),
  authorizationNotifyType: Schema.optionalKey(Schema.String),
});

const PaymentNotice = Schema.Struct({
  result: Outcome,
  paymentRequestId: Schema.String,
  paymentId: Schema.String,
  paymentAmount: Amount,
});

const RefundNotice = Schema.Struct({
  result: Outcome,
  refundStatus: Schema.String,
  refundRequestId: Schema.String,
  refundAmount: Amount,
});

const Revoked = Schema.Struct({ accessToken: Schema.String });

const Body = Schema.fromJsonString(Schema.Json);

/** What cancelling an older payment may answer when it no longer waits. */
const over = ["ORDER_NOT_EXIST", "ORDER_STATUS_INVALID", "ORDER_IS_CLOSED", "CANCEL_WINDOW_EXCEED"];

const failed = ({ resultCode, resultMessage, resultStatus }: Outcome) => {
  if (resultCode === "INVALID_SIGNATURE")
    return Failure.refused(
      "Antom does not take the signature: the private key does not belong to the public key in Antom Dashboard.",
    );
  const detail = `${resultMessage} (${resultCode})`;
  return resultStatus === "U" ? Failure.unreachable(detail) : Failure.refused(detail);
};

/** What an answer brings when it is a success, and its failure otherwise. */
const succeeded =
  <S extends Schema.Constraint>(schema: S) =>
  (answered: Http.Answer & { readonly result: Outcome }) =>
    answered.result.resultStatus === "S" ? Http.json(schema)(answered) : failed(answered.result);

/** Antom writes the time of a request in milliseconds, or as in ISO 8601. */
const timeOf = (text: string) => (/^\d+$/.test(text) ? DateTime.make(Number(text)) : DateTime.make(text));

const isTelephone = ({ userAgent }: Gateway.Visitor) => /Mobi|Android/i.test(userAgent);

/** Antom wants the system of a telephone, where it is known. */
const systemOf = ({ userAgent }: Gateway.Visitor) => {
  if (/iPhone|iPad|iPod/.test(userAgent)) return { osType: "IOS" };
  return /Android/.test(userAgent) ? { osType: "ANDROID" } : {};
};

const unitsOf = (money: Money.Money) => Money.toUnits(money, Money.usualDecimals(money.currency.code));

const unclear = (detail: string) => () => new Failure.ModuleError({ reason: "Unreachable", detail });

/** Money as Antom writes it: the code of its currency and a whole number of its smallest unit. */
const moneyOf = Effect.fnUntraced(function* ({ currency, value }: Amount) {
  const code = yield* Effect.mapError(
    Schema.decodeEffect(Domain.CurrencyCode)(currency),
    unclear(`Antom wrote a currency that makes no sense: ${currency}.`),
  );
  const units = yield* Option.match(Money.Amount.parse(value, 0), {
    onNone: () => Failure.unreachable(`Antom wrote an amount that makes no sense: ${value} ${currency}.`),
    onSome: Effect.succeed,
  });
  return Money.fromUnits(units, code, Money.usualDecimals(code));
});

const pageOf = (text: string) =>
  Effect.mapError(Schema.decodeEffect(Gateway.Page)(text), unclear("Antom gave a page that makes no sense."));

export const alipayGlobal = Gateway.make({
  settings: Schema.Struct({
    clientId: Setting.Line,
    privateKey: Setting.SecretText,
    antomPublicKey: Setting.Text,
    region: Setting.Choice(["asia", "northAmerica", "unitedStates", "europe"]),
    settlementCurrency: Setting.Choice(["USD", "SGD", "HKD", "JPY", "AUD", "CAD", "EUR", "GBP"]),
    keepAccounts: Setting.Flag,
  }),
  means: "online",
  // Payments name their address. Refunds and revoked authorisations are told at the one set in Antom Dashboard.
  notifications: { events: ["notifyRefund", "notifyAuthorization"], before: "keepAccounts" },
  taken: { type: "application/json", body: takenBody },
  open: Effect.fnUntraced(function* ({
    antomPublicKey,
    clientId,
    keepAccounts,
    privateKey,
    region,
    settlementCurrency,
  }) {
    const { verifying: client } = yield* Http.Http;
    const random = yield* SecureRandom.SecureRandom;
    const { read, transaction } = yield* Tables.Database;
    const { sign, verify } = yield* Signing.signing;
    const own = yield* Signing.privateKey(Redacted.value(privateKey), "The private key");
    const antoms = yield* Signing.publicKey(antomPublicKey, "Antom's public key");
    const currency = Domain.CurrencyCode.make(settlementCurrency);
    // Client IDs of the test mode say so, and only their path differs.
    const isTest = String.startsWith("SANDBOX_")(clientId);
    const base = isTest ? "/ams/sandbox/api" : "/ams/api";
    const fresh = Effect.map(random.randomBytes(16), Hex.encode);

    /** Asks Antom, and gives what it answered once its signature is verified, whether it failed or not. */
    const call = Effect.fn("Antom.call")(function* (endpoint: string, body: Schema.Json) {
      const path = `${base}${endpoint}`;
      const text = yield* Effect.orDie(Schema.encodeEffect(Body)(body));
      const time = `${DateTime.toEpochMillis(yield* DateTime.now)}`;
      const signature = yield* sign(own, Signing.content(path, clientId, time, text));
      const answer = yield* Http.exchange(
        client,
        HttpClientRequest.post(`${hosts[region]}${path}`).pipe(
          HttpClientRequest.setHeaders({
            "client-id": clientId,
            "request-time": time,
            signature: Signing.header(signature),
          }),
          HttpClientRequest.bodyText(text, "application/json; charset=UTF-8"),
        ),
      );
      if (!Http.isSuccess(answer)) return yield* Failure.unreachable(`Antom answered with status ${answer.status}.`);
      const { result } = yield* Http.json(Answered)(answer);
      const signed = Signing.signatureIn(answer.headers["signature"]);
      // A failure that is not signed does no harm, as nothing is believed of it.
      if (Option.isNone(signed))
        return yield* result.resultStatus === "S"
          ? Failure.refused("Antom's answer bears no signature.")
          : failed(result);
      const answered = Signing.content(path, clientId, answer.headers["response-time"] ?? "", answer.text);
      if (!(yield* verify(antoms, answered, signed.value)))
        return yield* Failure.refused("Antom's answer does not match Antom's public key, which must be another.");
      return { ...answer, result };
    });

    const tradeOf = (id: string) =>
      read.select().from(trades).where(eq(trades.id, id)).pipe(Effect.map(Array.head), Effect.orDie);

    /**
     * The payment requests of the checkouts of a payable that may still be
     * paid or told of, the latest first. Those that ended more than a day ago
     * are not told of any more.
     */
    const tradesOf = Effect.fnUntraced(function* (payableId: Gateway.PayableId) {
      const now = yield* DateTime.now;
      return yield* read
        .select()
        .from(trades)
        .where(
          and(
            eq(trades.payable, payableId),
            eq(trades.charge, false),
            gt(trades.expires, DateTime.subtract(now, { days: 1 })),
          ),
        )
        .orderBy(desc(trades.expires))
        .pipe(Effect.orDie);
    });

    /**
     * A new payment request, kept before it is sent, so that whatever Antom
     * tells of it is known to be ours. That of a charge is the one that the
     * charge sends again.
     */
    const begin = Effect.fnUntraced(function* (trade: Omit<typeof trades.$inferInsert, "id">) {
      const id = yield* fresh;
      yield* Effect.orDie(
        transaction(
          Effect.gen(function* () {
            const writer = yield* Tables.Writer;
            yield* writer.insert(trades).values({ id, ...trade });
            if (trade.charge)
              yield* writer.insert(charges).values({ payable: trade.payable, units: trade.units, trade: id });
          }),
        ),
      );
      return id;
    });

    /** Antom fails the same request again, so the next charge makes a new one. */
    const forgetFailed = (id: string) =>
      Effect.orDie(transaction(Tables.Writer.use((writer) => writer.delete(charges).where(eq(charges.trade, id)))));

    /** The payment that Antom tells of, if it is one of a request of ours, for what the request asked. */
    const paymentOf = Effect.fnUntraced(function* (id: string, paymentId: string, paid: Amount) {
      const trade = yield* tradeOf(id);
      if (Option.isNone(trade)) return [];
      const amount = yield* moneyOf(paid);
      const { currency: asked, units } = trade.value;
      if (amount.currency.code !== asked || amount.amount !== units)
        return yield* Failure.refused(
          `Antom tells of ${paid.value} ${paid.currency} for a payment of ${units} ${asked}, in the smallest unit.`,
        );
      const event: Gateway.Event = {
        _tag: "Paid",
        payableId: trade.value.payable,
        reference: paymentId,
        amount,
        fee: null,
        kept: null,
      };
      return [event];
    });

    /** A charge of ours that failed after it was in process. The customer is told; a checkout that lapsed is not news. */
    const chargeFailed = Effect.fnUntraced(function* (id: string, reference: string, reason: string) {
      const trade = yield* tradeOf(id);
      if (Option.isNone(trade) || !trade.value.charge) return [];
      yield* forgetFailed(id);
      const event: Gateway.Event = { _tag: "Failed", payableId: trade.value.payable, reference, reason };
      return [event];
    });

    const inquiry = (id: string) => call("/v1/payments/inquiryPayment", { paymentRequestId: id });

    /** Whether an older request still waits to be paid. */
    const waits = (id: string) =>
      Effect.flatMap(inquiry(id), (inquired) =>
        inquired.result.resultCode === "ORDER_NOT_EXIST"
          ? Effect.succeed(false)
          : Effect.map(succeeded(Inquired)(inquired), ({ paymentStatus }) => paymentStatus === "PROCESSING"),
      );

    /** Cancels a request that waits. One that was paid must be left alone: cancelling it would pay it back. */
    const cancel = (id: string) =>
      Effect.flatMap(call("/v1/payments/cancel", { paymentRequestId: id }), ({ result }) =>
        result.resultStatus === "S" || Array.contains(over, result.resultCode) ? Effect.void : failed(result),
      );

    const orderOf = ({ description, payableId }: Gateway.Payable, units: number) => {
      const money = { currency, value: `${units}` };
      return {
        order: { referenceOrderId: payableId, orderDescription: String.slice(0, 256)(description), orderAmount: money },
        paymentAmount: money,
        settlementStrategy: { settlementCurrency: currency },
      };
    };

    const inCurrency = (payable: Gateway.Payable) =>
      payable.amount.currency.code === currency
        ? unitsOf(payable.amount)
        : Failure.refused(`Antom takes only ${currency}, the settlement currency.`);

    const keeping = {
      keepsFromHolder: true,

      keep: Effect.fn("Antom.keep")(function* ({ customer, returnUrl }: Gateway.Keeping) {
        const state = yield* fresh;
        const { applinkUrl, normalUrl } = yield* succeeded(Consulted)(
          yield* call("/v1/authorizations/consult", {
            customerBelongsTo: walletOf(customer),
            authRedirectUrl: returnUrl.href,
            scopes: ["AGREEMENT_PAY"],
            authState: state,
            // Keeping is not told of the browser. Alipay's page for computers shows a code to scan with the app.
            env: { terminalType: "WEB" },
          }),
        );
        const page = normalUrl ?? applinkUrl;
        if (page === undefined) return yield* Failure.unreachable("Antom gave no page to authorise on.");
        return { _tag: "Redirect", url: yield* pageOf(page), held: state } satisfies Gateway.Begun;
      }),

      kept: Effect.fn("Antom.kept")(function* (
        customer: Gateway.Holder,
        parameters: Readonly<Record<string, string>>,
        held: string | null,
      ) {
        if (held === null || parameters["authState"] !== held)
          return yield* Failure.refused("The authorisation was not begun on this visit.");
        const code = parameters["authCode"];
        if (code === undefined) return yield* Failure.refused("Alipay did not authorise auto debit.");
        const wallet = walletOf(customer);
        const token = yield* succeeded(Token)(
          yield* call("/v1/authorizations/applyToken", {
            grantType: "AUTHORIZATION_CODE",
            customerBelongsTo: wallet,
            authCode: code,
          }),
        );
        const ends = Option.flatMap(Option.fromUndefinedOr(token.accessTokenExpiryTime), DateTime.make);
        const { name } = wallets[wallet];
        const kept: Gateway.Kept = {
          token: Redacted.make(token.accessToken),
          label: token.userLoginId === undefined ? name : `${name} ${token.userLoginId}`,
          expires: Option.getOrNull(Option.map(ends, (at) => String.slice(0, 7)(DateTime.formatIsoDateUtc(at)))),
        };
        const event: Gateway.Event = { _tag: "Kept", customerId: customer.id, kept };
        return [event];
      }),

      // Antom has no field that tells who started a charge of a kept Alipay account.
      charge: Effect.fn("Antom.charge")(function* (payable: Gateway.Payable, token: Redacted.Redacted) {
        const units = yield* inCurrency(payable);
        const known = yield* read
          .select({ trade: charges.trade })
          .from(charges)
          .where(and(eq(charges.payable, payable.payableId), eq(charges.units, units)))
          .pipe(Effect.map(Array.head), Effect.orDie);
        const now = yield* DateTime.now;
        const id = Option.isSome(known)
          ? known.value.trade
          : yield* begin({
              payable: payable.payableId,
              units,
              currency,
              expires: DateTime.add(now, paying),
              charge: true,
            });
        const answered = yield* call("/v1/payments/pay", {
          productCode: "AGREEMENT_PAYMENT",
          paymentRequestId: id,
          ...orderOf(payable, units),
          paymentMethod: { paymentMethodType: walletOf(payable.customer), paymentMethodId: Redacted.value(token) },
          paymentNotifyUrl: payable.notifyUrl.href,
        });
        // How it ends is told by notification.
        if (answered.result.resultCode === "PAYMENT_IN_PROCESS") return [];
        if (answered.result.resultStatus === "F") yield* forgetFailed(id);
        const { paymentAmount, paymentId } = yield* succeeded(Charged)(answered);
        return yield* paymentOf(id, paymentId, paymentAmount);
      }),

      forget: (token: Redacted.Redacted) =>
        call("/v1/authorizations/revoke", { accessToken: Redacted.value(token) }).pipe(
          Effect.flatMap(({ result }) =>
            // One that is gone already is forgotten as well.
            result.resultStatus === "S" || result.resultCode === "INVALID_ACCESS_TOKEN" ? Effect.void : failed(result),
          ),
          Effect.withSpan("Antom.forget"),
        ),
    };

    return {
      ...(keepAccounts ? keeping : {}),
      currencies: [currency],
      isTest,

      // A request that does not exist, told with a valid signature, proves both keys.
      trial: Effect.flatMap(fresh, inquiry).pipe(
        Effect.flatMap(({ result }) =>
          result.resultStatus === "S" || result.resultCode === "ORDER_NOT_EXIST" ? Effect.void : failed(result),
        ),
        Effect.withSpan("Antom.trial"),
      ),

      checkout: Effect.fn("Antom.checkout")(function* (payable: Gateway.Payable, visitor: Gateway.Visitor) {
        const { customer, notifyUrl, payableId, returnUrl } = payable;
        const units = yield* inCurrency(payable);
        const now = yield* DateTime.now;
        const before = yield* tradesOf(payableId);
        const waiting = yield* Effect.filter(Array.filter(before, isOpen(now)), ({ id }) => waits(id));
        yield* Effect.forEach(waiting, ({ id }) => cancel(id), { discard: true });
        const id = yield* begin({
          payable: payableId,
          units,
          currency,
          expires: DateTime.add(now, paying),
          charge: false,
        });
        const telephone = isTelephone(visitor);
        const wallet = walletOf(customer);
        const answered = yield* call("/v1/payments/pay", {
          productCode: "CASHIER_PAYMENT",
          paymentRequestId: id,
          ...orderOf(payable, units),
          paymentMethod: { paymentMethodType: wallet },
          paymentRedirectUrl: returnUrl.href,
          paymentNotifyUrl: notifyUrl.href,
          env: telephone
            ? { terminalType: "WAP", ...systemOf(visitor), clientIp: visitor.ip }
            : { terminalType: "WEB", clientIp: visitor.ip },
          locale: locales[customer.language],
        });
        // A cashier payment waits for the customer, which Antom tells as one in process.
        if (answered.result.resultCode !== "PAYMENT_IN_PROCESS") return yield* failed(answered.result);
        const { normalUrl, orderCodeForm } = yield* Http.json(Created)(answered);
        const code = Array.findFirst(orderCodeForm?.codeDetails ?? [], ({ displayType }) => displayType === "TEXT");
        if (!telephone && Option.isSome(code))
          return {
            _tag: "Scan",
            code: code.value.codeValue,
            text: wallets[wallet].scan,
            expiresAt: Option.getOrNull(
              Option.flatMap(Option.fromUndefinedOr(orderCodeForm?.expireTime), (at) => DateTime.make(at)),
            ),
          } satisfies Gateway.Checkout;
        if (normalUrl === undefined) return yield* Failure.unreachable("Antom gave neither a code nor a page.");
        return { _tag: "Redirect", url: yield* pageOf(normalUrl) } satisfies Gateway.Checkout;
      }),

      notified: Effect.fn("Antom.notified")(function* (notification: Gateway.Notification) {
        const { body, headers, url } = notification;
        const signed = Signing.signatureIn(headers["signature"]);
        const sender = headers["client-id"] ?? "";
        const time = headers["request-time"] ?? "";
        const content = Signing.content(`${url.pathname}${url.search}`, sender, time, body);
        if (Option.isNone(signed) || !(yield* verify(antoms, content, signed.value)))
          return yield* Failure.refused("The notification does not bear Antom's signature.");
        if (sender !== clientId) return yield* Failure.refused(`The notification is for the client ID ${sender}.`);
        const sent = timeOf(time);
        if (Option.isNone(sent) || DateTime.isLessThan(DateTime.add(sent.value, believed), yield* DateTime.now))
          return yield* Failure.refused(`The notification was sent at ${time}, too long ago.`);
        const { authorizationNotifyType, notifyType } = yield* Gateway.notice(Kind)(notification);
        if (notifyType === "PAYMENT_RESULT") {
          const { paymentAmount, paymentId, paymentRequestId, result } =
            yield* Gateway.notice(PaymentNotice)(notification);
          return result.resultStatus === "S"
            ? yield* paymentOf(paymentRequestId, paymentId, paymentAmount)
            : yield* chargeFailed(paymentRequestId, paymentId, result.resultMessage);
        }
        if (notifyType === "REFUND_RESULT") {
          const { refundAmount, refundRequestId, refundStatus, result } =
            yield* Gateway.notice(RefundNotice)(notification);
          const refund = yield* read
            .select({ payment: refunds.payment })
            .from(refunds)
            .where(eq(refunds.request, refundRequestId))
            .pipe(Effect.map(Array.head), Effect.orDie);
          if (Option.isNone(refund)) return [];
          const payment = refund.value.payment;
          const event: Gateway.Event =
            refundStatus === "SUCCESS"
              ? {
                  _tag: "Refunded",
                  payment,
                  reference: refundRequestId,
                  amount: yield* moneyOf(refundAmount),
                }
              : {
                  _tag: "RefundFailed",
                  payment,
                  reference: refundRequestId,
                  reason: result.resultMessage,
                };
          return [event];
        }
        // The holder took back the authorisation in Alipay, or it was revoked here.
        if (authorizationNotifyType === "TOKEN_CANCELED") {
          const { accessToken } = yield* Gateway.notice(Revoked)(notification);
          const event: Gateway.Event = { _tag: "Lapsed", token: Redacted.make(accessToken) };
          return [event];
        }
        return [];
      }),

      returned: Effect.fn("Antom.returned")(function* (payable: Gateway.Payable) {
        const found = yield* Effect.forEach(
          yield* tradesOf(payable.payableId),
          Effect.fnUntraced(function* ({ id }) {
            const inquired = yield* inquiry(id);
            if (inquired.result.resultCode === "ORDER_NOT_EXIST") return [];
            const { paymentAmount, paymentId, paymentStatus } = yield* succeeded(Inquired)(inquired);
            if (paymentStatus !== "SUCCESS" || paymentId === undefined || paymentAmount === undefined) return [];
            return yield* paymentOf(id, paymentId, paymentAmount);
          }),
        );
        return Array.flatten(found);
      }),

      refund: Effect.fn("Antom.refund")(function* (payment: string, amount: Money.Money, key: string) {
        const units = yield* unitsOf(amount);
        // The notification of a refund names its payment only at times.
        yield* Effect.orDie(
          transaction(
            Tables.Writer.use((writer) =>
              writer
                .insert(refunds)
                .values({ request: key, payment })
                .onConflictDoUpdate({ target: refunds.request, set: { payment } }),
            ),
          ),
        );
        const answered = yield* call("/v1/payments/refund", {
          refundRequestId: key,
          paymentId: payment,
          refundAmount: { currency: amount.currency.code, value: `${units}` },
        });
        // How it ends is told by notification.
        if (answered.result.resultCode === "REFUND_IN_PROCESS") return [];
        yield* succeeded(Schema.Struct({}))(answered);
        const event: Gateway.Event = { _tag: "Refunded", payment, reference: key, amount };
        return [event];
      }),
    };
  }),
});
