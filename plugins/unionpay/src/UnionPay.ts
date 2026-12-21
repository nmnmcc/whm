/**
 * UnionPay's online payment for merchants in mainland China (全渠道, version
 * 5.1.0): its gateway page on computers and on telephones, where customers pay
 * with a card, online banking or 云闪付, and, with 二维码支付, a code on
 * computers that 云闪付 and the apps of banks scan.
 */
import { Certificates, Domain, Failure, Gateway, Http, Money, Plugin, Setting, Tables } from "@nmnmcc/wsctl/plugin";
import { asc, eq, type SQL } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Record, Redacted, Schema, String } from "effect";
import { type Digest, KeyFormat, SecureRandom, type Signature } from "effect/crypto";
import { Hex } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import { type Authorities, unionpay as published } from "./Authorities.ts";
import { answerOf, chainOf, type Fields, rsa, sign, verified } from "./Messages.ts";
import { refunds, trades } from "./Tables.ts";
import { texts } from "./texts.ts";

const hosts = { production: "https://acpgateway.cup.com.cn", test: "https://gateway.test.cup.com.cn" };

const yuan = Domain.CurrencyCode.make("CNY");

/** Amounts in fen, as UnionPay writes them. */
const Fen = Schema.String.check(Schema.isPattern(/^\d{1,12}$/));

const inYuan = (fen: string): Money.Money => Money.fromUnits(Money.Amount.Amount.make(globalThis.Number(fen)), yuan, 2);

/** What a customer pays, in fen. UnionPay takes nothing but yuan. */
const fenOf = (money: Money.Money) =>
  money.currency.code === yuan
    ? Effect.map(Money.toUnits(money, 2), (fen) => `${fen}`)
    : Failure.refused(`UnionPay takes yuan only, not ${money.currency.code}.`);

/** UnionPay counts in Beijing time, which is eight hours ahead of UTC all year, as `YYYYMMDDhhmmss`. */
const beijing = (moment: DateTime.Utc) =>
  pipe(DateTime.add(moment, { hours: 8 }), DateTime.formatIso, String.replace(/\D/g, ""), String.slice(0, 14));

/** Telephones get UnionPay's page for telephones, where users of 云闪付 sign in. */
const isTelephone = ({ userAgent }: Gateway.Visitor) => /Mobi|Android|iPhone|iPad|HarmonyOS/.test(userAgent);

/** A trade that succeeded. `A6` is a success with a flaw, which is paid all the same. */
const succeeded: ReadonlyArray<string> = ["00", "A6"];

/** A trade that UnionPay has taken and not finished. */
const underWay = ["03", "04", "05"];

/** What is busy or not open now may work later. */
const passing = ["02", "03", "04", "05", "06", "37"];

/** One checkout of a payable, as UnionPay was sent it. */
const columns = {
  payableId: trades.payableId,
  orderId: trades.orderId,
  txnTime: trades.txnTime,
  txnAmt: trades.txnAmt,
  bizType: trades.bizType,
  channelType: trades.channelType,
  backUrl: trades.backUrl,
};
type Trade = Pick<typeof trades.$inferSelect, keyof typeof columns>;

/** How UnionPay knows a trade or a refund: by its order and the time that it was sent. */
interface Asked {
  readonly orderId: string;
  readonly txnTime: string;
}

/** What every answer says. */
const Answer = Schema.Struct({ respCode: Schema.String, respMsg: Schema.String });

/** What a query finds of a trade or a refund. */
const Found = Schema.Struct({
  origRespCode: Schema.String,
  origRespMsg: Schema.optionalKey(Schema.String),
  queryId: Schema.String,
  txnAmt: Fen,
});
type Found = typeof Found.Type;

/** A payment that UnionPay tells of. It tells only of those that succeeded. */
const Consumed = Schema.Struct({
  txnType: Schema.Literal("01"),
  respCode: Schema.Literals(["00", "A6"]),
  orderId: Schema.String,
  queryId: Schema.String,
  txnAmt: Fen,
});

/** A refund that UnionPay tells of, whether it succeeded or failed. */
const Refund = Schema.Struct({
  txnType: Schema.Literal("04"),
  respCode: Schema.String,
  respMsg: Schema.String,
  origQryId: Schema.String,
  queryId: Schema.String,
  txnAmt: Fen,
});

const read =
  <S extends Schema.Constraint>(schema: S) =>
  (fields: Fields): Effect.Effect<S["Type"], Failure.ModuleError, S["DecodingServices"]> =>
    Schema.decodeEffect(schema)(fields).pipe(
      Effect.mapError(
        () => new Failure.ModuleError({ reason: "Unreachable", detail: "UnionPay’s answer makes no sense." }),
      ),
    );

/** Why UnionPay did not do something, in its words. */
const refusal = (fields: Fields) => {
  const code = fields["respCode"] ?? "";
  const words = `${fields["respMsg"] ?? ""} (${code})`;
  if (code === "11")
    return Failure.refused(
      `UnionPay does not accept the signature: the merchant number, the signing key and its certificate do not belong together. ${words}`,
    );
  return Array.contains(passing, code)
    ? Failure.unreachable(`UnionPay: ${words}`)
    : Failure.refused(`UnionPay: ${words}`);
};

const privateKeyPem = /-----BEGIN (RSA )?PRIVATE KEY-----[A-Za-z0-9+/=\s]+-----END \1PRIVATE KEY-----/;
const certificatePem = /-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----/;

/** The key out of what openssl writes, which may have lines about the PFX file around it. */
const keyOf = (text: string) =>
  Option.match(String.match(privateKeyPem)(text), {
    onNone: () => Failure.refused("The signing key is not a private key in PEM without a password."),
    onSome: ([block, pkcs1]) =>
      KeyFormat.decodePrivate(KeyFormat.pem(pkcs1 === undefined ? KeyFormat.pkcs8 : KeyFormat.pkcs1), rsa, block).pipe(
        Effect.mapError(
          () => new Failure.ModuleError({ reason: "Refused", detail: "The signing key is not an RSA key." }),
        ),
      ),
  });

/** The certificate out of what openssl writes. */
const certificateOf = (text: string) =>
  Option.match(String.match(certificatePem)(text), {
    onNone: () => Failure.refused("The signing certificate is not in PEM."),
    onSome: ([block]) => Certificates.read(block),
  });

const scan = Plugin.translated(texts, (words) => words.scan);

/** Makes the module, trusting these authorities to issue UnionPay's certificates. */
export const make = (authorities: Authorities) =>
  Gateway.make({
    settings: Schema.Struct({
      merchantNumber: Setting.Line,
      signingKey: Setting.SecretText,
      signingCertificate: Setting.Text,
      sandbox: Setting.Flag,
      qrCode: Setting.Flag,
    }),
    means: "card",
    taken: { type: "text/plain", body: "ok" },
    open: Effect.fnUntraced(function* ({ merchantNumber, qrCode, sandbox, signingCertificate, signingKey }) {
      const privateKey = yield* keyOf(Redacted.value(signingKey));
      const { serialNumber } = yield* certificateOf(signingCertificate);
      const chain = yield* chainOf(sandbox ? authorities.test : authorities.production);
      const host = sandbox ? hosts.test : hosts.production;
      const { verifying: client } = yield* Http.Http;
      const random = yield* SecureRandom.SecureRandom;
      const crypto = yield* Effect.context<Digest.Digest | Signature.Signature>();
      const database = yield* Tables.Database;

      const common = {
        version: "5.1.0",
        encoding: "UTF-8",
        signMethod: "01",
        accessType: "0",
        merId: merchantNumber,
        certId: serialNumber,
      };
      const signed = (fields: Fields) => Effect.provideContext(sign(privateKey, { ...common, ...fields }), crypto);
      const trusted = (fields: Fields) => Effect.provideContext(verified(fields, chain), crypto);

      /** A new name for a trade or a refund: 32 hexadecimal digits, as UnionPay takes 8 to 40 letters and digits. */
      const newOrderId = Effect.map(random.randomBytes(16), Hex.encode);

      /** Asks UnionPay, and believes what it answers only once its signature is verified. */
      const ask = Effect.fnUntraced(function* (path: string, fields: Fields) {
        const request = HttpClientRequest.post(`${host}/gateway/api/${path}`).pipe(
          HttpClientRequest.bodyUrlParams(yield* signed(fields)),
        );
        const answer = yield* Http.exchange(client, request);
        if (!Http.isSuccess(answer))
          return yield* Gateway.failure(answer.status, `UnionPay answered with status ${answer.status}.`);
        const received = answerOf(answer.text);
        // What UnionPay cannot read at all it names in a line of text, such as "Invalid request.".
        if (!Record.has(received, "signature"))
          return yield* Failure.refused(`UnionPay did not take the request: ${String.slice(0, 200)(answer.text)}`);
        return yield* trusted(received);
      });

      /** What UnionPay knows of a trade or a refund, if it knows it. */
      // Only what names the order is sent: the query has a business type of its own, and takes no other fields.
      const query = Effect.fnUntraced(function* ({ orderId, txnTime }: Asked) {
        const answer = yield* ask("queryTrans.do", {
          txnType: "00",
          txnSubType: "00",
          bizType: "000000",
          orderId,
          txnTime,
        });
        const { respCode } = yield* read(Answer)(answer);
        if (respCode === "34") return Option.none<Found>();
        if (respCode !== "00") return yield* refusal(answer);
        return Option.some(yield* read(Found)(answer));
      });

      const write = <A, E>(change: Effect.Effect<A, E, Tables.Writer>) =>
        Effect.asVoid(Effect.orDie(database.transaction(change)));

      /** The trades that a condition finds, the oldest first. */
      const tradesWhere = (condition: SQL) =>
        Effect.orDie(database.read.select(columns).from(trades).where(condition).orderBy(asc(trades.createdAt)));

      /** A payment of a trade of this module is booked with the amount that the trade asked for, and no other. */
      const paid = Effect.fnUntraced(function* (trade: Trade, queryId: string, txnAmt: string) {
        if (txnAmt !== trade.txnAmt)
          return yield* Failure.refused(
            `UnionPay tells of ${txnAmt} fen for order ${trade.orderId}, which asked for ${trade.txnAmt}.`,
          );
        yield* write(
          Tables.Writer.use((writer) =>
            writer.update(trades).set({ queryId }).where(eq(trades.orderId, trade.orderId)),
          ),
        );
        return {
          _tag: "Paid",
          payableId: trade.payableId,
          reference: queryId,
          amount: inYuan(txnAmt),
          fee: null,
          kept: null,
        } satisfies Gateway.Event;
      });

      return {
        currencies: [yuan],
        isTest: sandbox,

        // UnionPay says that an order does not exist only to a merchant whose signature it accepts.
        trial: Effect.gen(function* () {
          yield* query({ orderId: yield* newOrderId, txnTime: beijing(yield* DateTime.now) });
        }).pipe(Effect.withSpan("UnionPay.trial")),

        checkout: Effect.fn("UnionPay.checkout")(function* (payable: Gateway.Payable, visitor: Gateway.Visitor) {
          const txnAmt = yield* fenOf(payable.amount);
          const now = yield* DateTime.now;
          const onTelephone = isTelephone(visitor);
          const scans = qrCode && !onTelephone;
          const trade: Trade = {
            payableId: payable.payableId,
            orderId: yield* newOrderId,
            txnTime: beijing(now),
            txnAmt,
            bizType: scans ? "000000" : "000201",
            channelType: scans || onTelephone ? "08" : "07",
            backUrl: payable.notifyUrl.href,
          };
          // Kept before UnionPay hears of it, so that whatever UnionPay tells of it finds it.
          yield* write(Tables.Writer.use((writer) => writer.insert(trades).values(trade)));
          const fields = {
            orderId: trade.orderId,
            txnTime: trade.txnTime,
            txnAmt,
            bizType: trade.bizType,
            channelType: trade.channelType,
            backUrl: trade.backUrl,
            txnType: "01",
            currencyCode: "156",
            reqReserved: payable.payableId,
          };
          if (scans) {
            // A day, the longest that a code of UnionPay is valid.
            const until = DateTime.add(now, { days: 1 });
            const answer = yield* ask("backTransReq.do", { ...fields, txnSubType: "07", payTimeout: beijing(until) });
            const { respCode } = yield* read(Answer)(answer);
            if (respCode !== "00") return yield* refusal(answer);
            const { qrCode: code } = yield* read(Schema.Struct({ qrCode: Schema.String }))(answer);
            return { _tag: "Scan", code, text: scan, expiresAt: until } satisfies Gateway.Checkout;
          }
          // As long as the page that hands the browser on to UnionPay lives.
          const until = DateTime.add(now, { minutes: 15 });
          return {
            _tag: "Posted",
            url: new URL(`${host}/gateway/api/frontTransReq.do`),
            fields: yield* signed({
              ...fields,
              txnSubType: "01",
              frontUrl: payable.returnUrl.href,
              payTimeout: beijing(until),
            }),
          } satisfies Gateway.Checkout;
        }),

        notified: Effect.fn("UnionPay.notified")(function* ({ body }: Gateway.Notification) {
          const fields = yield* trusted(Record.fromEntries(new URLSearchParams(body)));
          if (fields["merId"] !== merchantNumber) return [];
          const payment = Schema.decodeUnknownOption(Consumed)(fields);
          if (Option.isSome(payment)) {
            const { orderId, queryId, txnAmt } = payment.value;
            const trade = Array.head(yield* tradesWhere(eq(trades.orderId, orderId)));
            return Option.isSome(trade) ? [yield* paid(trade.value, queryId, txnAmt)] : [];
          }
          const refund = Schema.decodeUnknownOption(Refund)(fields);
          if (Option.isNone(refund)) return [];
          const { origQryId, queryId, respCode, respMsg, txnAmt } = refund.value;
          return [
            respCode === "00"
              ? { _tag: "Refunded", payment: origQryId, reference: queryId, amount: inYuan(txnAmt) }
              : { _tag: "RefundFailed", payment: origQryId, reference: queryId, reason: respMsg },
          ] satisfies ReadonlyArray<Gateway.Event>;
        }),

        // Nothing that comes back with the customer is believed: UnionPay is asked about each trade of the payable.
        returned: Effect.fn("UnionPay.returned")(function* (payable: Gateway.Payable) {
          const kept = yield* tradesWhere(eq(trades.payableId, payable.payableId));
          const found = yield* Effect.forEach(kept, (trade) =>
            Effect.map(
              query(trade),
              Option.map((outcome) => ({ trade, ...outcome })),
            ),
          );
          const done = Array.filter(Array.getSomes(found), ({ origRespCode }) =>
            Array.contains(succeeded, origRespCode),
          );
          if (Array.isReadonlyArrayNonEmpty(done))
            return yield* Effect.forEach(done, ({ queryId, trade, txnAmt }) => paid(trade, queryId, txnAmt));
          // The latest checkout tells whether the customer has failed or may still pay.
          const latest = Option.flatten(Array.last(found));
          if (Option.isNone(latest) || Array.contains(underWay, latest.value.origRespCode)) return [];
          const { origRespCode, origRespMsg, queryId } = latest.value;
          return [
            { _tag: "Failed", payableId: payable.payableId, reference: queryId, reason: origRespMsg ?? origRespCode },
          ];
        }),

        refund: Effect.fn("UnionPay.refund")(function* (payment: string, money: Money.Money, key: string) {
          const txnAmt = yield* fenOf(money);
          const trade = Array.head(yield* tradesWhere(eq(trades.queryId, payment)));
          if (Option.isNone(trade)) return yield* Failure.refused(`The payment ${payment} is not one of this module.`);
          const before = Array.head(
            yield* Effect.orDie(
              database.read
                .select({ orderId: refunds.orderId, txnTime: refunds.txnTime })
                .from(refunds)
                .where(eq(refunds.key, key)),
            ),
          );
          // Asked for before: UnionPay knows how it went, unless it never got it.
          const found = Option.isSome(before) ? yield* query(before.value) : Option.none<Found>();
          if (Option.isSome(found)) {
            const { origRespCode, queryId, txnAmt: back } = found.value;
            if (origRespCode === "00") return [{ _tag: "Refunded", payment, reference: queryId, amount: inYuan(back) }];
            if (Array.contains(underWay, origRespCode)) return [];
          }
          // What UnionPay never got is sent again as it was; what failed is asked for anew.
          const asked =
            Option.isSome(before) && Option.isNone(found)
              ? before.value
              : { orderId: yield* newOrderId, txnTime: beijing(yield* DateTime.now) };
          yield* write(
            Tables.Writer.use((writer) =>
              writer
                .insert(refunds)
                .values({ key, ...asked })
                .onConflictDoUpdate({ target: refunds.key, set: asked }),
            ),
          );
          const answer = yield* ask("backTransReq.do", {
            ...asked,
            txnType: "04",
            txnSubType: "00",
            bizType: trade.value.bizType,
            channelType: trade.value.channelType,
            backUrl: trade.value.backUrl,
            origQryId: payment,
            txnAmt,
          });
          const { respCode } = yield* read(Answer)(answer);
          // UnionPay has taken it, now or before, and tells later whether the money went back.
          if (respCode === "00" || respCode === "12" || Array.contains(underWay, respCode)) return [];
          yield* write(Tables.Writer.use((writer) => writer.delete(refunds).where(eq(refunds.key, key))));
          return yield* refusal(answer);
        }),
      };
    }),
  });

/** UnionPay, trusting the authorities that UnionPay publishes. */
export const unionpay = make(published);
