/**
 * A WeChat Pay that runs anywhere, a browser included. It answers the
 * requests of the plugin as WeChat Pay documents them: it checks their
 * signatures, refuses what WeChat Pay refuses with the same codes, keeps
 * trades and refunds, and signs its answers. It tells of payments and
 * refunds with notifications that it signs and encrypts as WeChat Pay does.
 */
import type { Gateway } from "@nmnmcc/wsctl/plugin";
import type { Received, Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Clock, DateTime, Effect, Option, Record, Ref, Result, Schema, String } from "effect";
import { Aead, Digest, KeyFormat, SecureRandom, Signature } from "effect/crypto";
import { Base64, Hex } from "effect/encoding";
import { Headers } from "effect/http";

import * as keys from "./keys.ts";

const rsa = Signature.rsaPkcs1v15({ hash: Digest.sha256, modulusLength: 2048 });

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Seconds that WeChat Pay lets the clock of a merchant be off. */
const tolerance = 5 * 60;

export interface Options {
  /** Mainland China, or outside it, as a merchant of its own or as the sub-merchant of an institution. */
  readonly region: "mainland" | "global" | "institution";
  /** What WeChat Pay signs with: the public key, which only mainland China has, or a platform certificate. */
  readonly signing: "publicKey" | "certificate";
  /** Whether WeChat Pay approved H5 payment. */
  readonly h5: boolean;
  /** Whether refunds in mainland China succeed at once, or stay processing until they are settled. */
  readonly refunds: "now" | "later";
}

/** A trade that may still be paid, as the demo shows it. */
export interface Waiting {
  readonly trade: string;
  /** What is scanned, or nothing for a page of a telephone. */
  readonly code: string | null;
  readonly amount: string;
  readonly currency: string;
  readonly subject: string;
}

export interface Fake {
  /** The settings of the module that talks to this fake. */
  readonly settings: Schema.Json;
  readonly answer: (received: Received) => Effect.Effect<Reply>;
  readonly waiting: Effect.Effect<ReadonlyArray<Waiting>>;
  /** Pays a trade, or tells of its payment once more, as WeChat Pay does until it is taken. */
  readonly pay: (trade: string) => Effect.Effect<Gateway.Notification>;
}

/** What tests do besides. */
export interface Channel extends Fake {
  readonly settings: { readonly [name: string]: Schema.Json };
  readonly refunds: Effect.Effect<
    ReadonlyArray<{ readonly id: string; readonly amount: number; readonly status: string }>
  >;
  /** Ends a refund that was taken, as WeChat Pay does later, and tells of it. */
  readonly settle: (refund: string, status: "SUCCESS" | "ABNORMAL" | "CLOSED") => Effect.Effect<Gateway.Notification>;
  /** Tells anything, signed and encrypted as WeChat Pay does. */
  readonly tell: (url: string, event: string, resource: Schema.Json) => Effect.Effect<Gateway.Notification>;
}

type State = "NOTPAY" | "SUCCESS" | "REFUND" | "CLOSED";

interface Trade {
  readonly number: string;
  readonly page: boolean;
  readonly code: string;
  readonly amount: number;
  readonly currency: string;
  readonly description: string;
  readonly notifyUrl: string;
  readonly created: number;
  readonly state: State;
  readonly reference: string | null;
  readonly paid: number | null;
}

interface Refund {
  readonly id: string;
  readonly number: string;
  readonly trade: string;
  readonly amount: number;
  readonly status: "PROCESSING" | "SUCCESS" | "ABNORMAL" | "CLOSED";
  readonly created: number;
  readonly notifyUrl: string | null;
}

interface Book {
  readonly trades: ReadonlyMap<string, Trade>;
  readonly refunds: ReadonlyMap<string, Refund>;
}

const merchantId = "1900000001";
const subMerchantId = "1900000002";
const appId = "wx8888888888888888";

/** The key of the merchant on one line, as a field of one line takes it when it is pasted. */
const oneLine = (pem: string): string => String.replace(/\s*\n\s*/g, "")(pem);

const Identity = Schema.Struct({
  appid: Schema.optionalKey(Schema.String),
  mchid: Schema.optionalKey(Schema.String),
  sp_appid: Schema.optionalKey(Schema.String),
  sp_mchid: Schema.optionalKey(Schema.String),
  sub_mchid: Schema.optionalKey(Schema.String),
});

const Ordered = Schema.Struct({
  ...Identity.fields,
  description: Schema.String,
  out_trade_no: Schema.String,
  time_expire: Schema.optionalKey(Schema.String),
  notify_url: Schema.String,
  trade_type: Schema.optionalKey(Schema.String),
  merchant_category_code: Schema.optionalKey(Schema.String),
  amount: Schema.Struct({ total: Schema.Int, currency: Schema.String }),
  scene_info: Schema.optionalKey(
    Schema.Struct({
      payer_client_ip: Schema.String,
      h5_info: Schema.optionalKey(Schema.Struct({ type: Schema.String })),
    }),
  ),
});

const Refunding = Schema.Struct({
  ...Identity.fields,
  transaction_id: Schema.optionalKey(Schema.String),
  out_trade_no: Schema.optionalKey(Schema.String),
  out_refund_no: Schema.String,
  notify_url: Schema.optionalKey(Schema.String),
  amount: Schema.Struct({ refund: Schema.Int, total: Schema.Int, currency: Schema.String }),
});

const readJson = <S extends Schema.Top & { readonly DecodingServices: never }>(schema: S, text: string) =>
  Schema.decodeOption(Schema.fromJsonString(schema))(text);

const writeJson = (value: Schema.Json): Effect.Effect<string> =>
  Effect.orDie(Schema.encodeEffect(Schema.fromJsonString(Schema.Json))(value));

/** Reads the fields of the header with which the merchant signs. */
const authorizationOf = (header: string) =>
  Option.map(String.match(/^WECHATPAY2-SHA256-RSA2048 (.+)$/)(header), ([, fields = ""]) =>
    Record.fromEntries(
      Array.map(Array.fromIterable(String.matchAll(/(\w+)="([^"]*)"/g)(fields)), ([, name = "", value = ""]) => [
        name,
        value,
      ]),
    ),
  );

const decimal = (amount: number): string => `${Math.floor(amount / 100)}.${String.padStart(2, "0")(`${amount % 100}`)}`;

/** RFC 3339 in the time of Beijing, as WeChat Pay writes its times. */
const beijing = (millis: number): string =>
  String.replace(
    /\.\d+/,
    "",
  )(DateTime.formatIsoOffset(DateTime.setZoneOffset(DateTime.makeUnsafe(millis), 8 * 60 * 60 * 1000)));

export const channel = Effect.fnUntraced(function* (options: Options) {
  const signer = yield* Signature.Signature;
  const aead = yield* Aead.Aead;
  const random = yield* SecureRandom.SecureRandom;
  const book = yield* Ref.make<Book>({ trades: new Map(), refunds: new Map() });

  const mainland = options.region === "mainland";
  const institution = options.region === "institution";
  const byPublicKey = mainland && options.signing === "publicKey";
  const host = mainland ? "api.mch.weixin.qq.com" : "apihk.mch.weixin.qq.com";
  const prefix = mainland ? "/v3/pay/transactions" : "/v3/global/transactions";
  const currency = mainland ? "CNY" : "USD";

  const merchantKey = yield* Effect.orDie(
    KeyFormat.decodePublic(KeyFormat.pem(KeyFormat.spki), rsa, keys.merchantPublicKey),
  );
  const wechatKey = yield* Effect.orDie(
    KeyFormat.decodePrivate(KeyFormat.pem(KeyFormat.pkcs8), rsa, byPublicKey ? keys.wechatPayKey : keys.platformKey),
  );
  const apiV3Key = yield* Effect.orDie(Aead.key(Aead.aes256Gcm, utf8(keys.apiV3Key)));
  const platformSerial = "5A1E6B2C3D4E5F60718293A4B5C6D7E8F9012345";
  const signerSerial = byPublicKey ? keys.wechatPayPublicKeyId : platformSerial;

  const owner = institution ? { sp_mchid: merchantId, sub_mchid: subMerchantId } : { mchid: merchantId };
  const identity = institution ? { ...owner, sp_appid: appId } : { ...owner, appid: appId };
  const isOwner = (given: typeof Identity.Type) =>
    institution ? given.sp_mchid === merchantId && given.sub_mchid === subMerchantId : given.mchid === merchantId;
  const isIdentity = (given: typeof Identity.Type) =>
    isOwner(given) && (institution ? given.sp_appid === appId : given.appid === appId);

  const settings: Channel["settings"] = mainland
    ? {
        appId,
        merchantId,
        certificateSerial: keys.merchantSerial,
        privateKey: keys.merchantKey,
        apiV3Key: keys.apiV3Key,
        publicKeyId: byPublicKey ? keys.wechatPayPublicKeyId : "",
        publicKey: byPublicKey ? oneLine(keys.wechatPayPublicKey) : "",
        h5: options.h5,
      }
    : {
        appId,
        merchantId,
        subMerchantId: institution ? subMerchantId : "",
        certificateSerial: keys.merchantSerial,
        privateKey: keys.merchantKey,
        apiV3Key: keys.apiV3Key,
        currency,
        merchantCategoryCode: "5734",
        h5: options.h5,
      };

  const digits = (count: number) =>
    Effect.map(random.randomBytes(count), (bytes) =>
      Array.join(
        Array.map(Array.fromIterable(bytes), (byte) => `${byte % 10}`),
        "",
      ),
    );

  const nonce = Effect.map(random.randomBytes(16), (bytes) => String.toUpperCase(Hex.encode(bytes)));

  /** Signs what WeChat Pay sends, with the headers that carry the signature. */
  const signed = (body: string) =>
    Effect.gen(function* () {
      const timestamp = `${Math.floor((yield* Clock.currentTimeMillis) / 1000)}`;
      const once = yield* nonce;
      const signature = yield* Effect.orDie(signer.sign(wechatKey, utf8(`${timestamp}\n${once}\n${body}\n`)));
      return {
        "wechatpay-serial": signerSerial,
        "wechatpay-signature": Base64.encode(signature),
        "wechatpay-timestamp": timestamp,
        "wechatpay-nonce": once,
        "wechatpay-signature-type": "WECHATPAY2-SHA256-RSA2048",
      };
    });

  const encrypted = (plain: string, associated: string) =>
    Effect.gen(function* () {
      const once = String.slice(0, 12)(yield* nonce);
      const sealed = yield* Effect.orDie(
        aead.encrypt(apiV3Key, utf8(plain), { nonce: utf8(once), aad: utf8(associated) }),
      );
      return {
        algorithm: "AEAD_AES_256_GCM",
        ciphertext: Base64.encode(sealed),
        associated_data: associated,
        nonce: once,
      };
    });

  const reply = (status: number, value: Schema.Json | null) =>
    Effect.gen(function* () {
      const body = value === null ? "" : yield* writeJson(value);
      return {
        status,
        headers: { ...(yield* signed(body)), ...(value === null ? {} : { "content-type": "application/json" }) },
        body: value === null ? null : body,
      } satisfies Reply;
    });

  const failure = (status: number, code: string, message: string) => reply(status, { code, message });

  const tell = (url: string, event: string, resource: Schema.Json) =>
    Effect.gen(function* () {
      const kind = String.startsWith("REFUND.")(event) ? "refund" : "transaction";
      const plain = yield* writeJson(resource);
      const body = yield* writeJson({
        id: yield* random.uuidV4(),
        create_time: beijing(yield* Clock.currentTimeMillis),
        resource_type: "encrypt-resource",
        event_type: event,
        summary: event,
        resource: { original_type: kind, ...(yield* encrypted(plain, kind)) },
      });
      return {
        url: new URL(url),
        headers: Headers.fromInput({ ...(yield* signed(body)), "content-type": "application/json" }),
        body,
      } satisfies Gateway.Notification;
    });

  const transaction = (trade: Trade): Schema.Json => {
    const paid = trade.reference !== null && trade.paid !== null;
    const reference = paid ? (mainland ? { transaction_id: trade.reference } : { id: trade.reference }) : {};
    // Customers outside mainland China pay in CNY, which WeChat Pay converts at its rate.
    const payer = mainland
      ? { payer_total: trade.amount, payer_currency: "CNY" }
      : {
          payer_total: Math.round(trade.amount * 0.92),
          payer_currency: "CNY",
          exchange_rate: { type: "SETTLEMENT_RATE", rate: 92_000_000 },
        };
    return {
      ...identity,
      out_trade_no: trade.number,
      ...reference,
      trade_type: trade.page ? "MWEB" : "NATIVE",
      trade_state: trade.state,
      trade_state_desc: trade.state,
      attach: "",
      ...(paid
        ? {
            bank_type: "OTHERS",
            success_time: beijing(trade.paid ?? 0),
            payer: { openid: "oUpF8uMuAJO_M2pxb1Q9zNjWeS6o" },
            amount: { total: trade.amount, currency: trade.currency, ...payer },
          }
        : { amount: { payer_currency: "CNY" } }),
    };
  };

  const refundOf = (refund: Refund, trade: Trade): Schema.Json => ({
    ...owner,
    out_trade_no: trade.number,
    transaction_id: trade.reference ?? "",
    out_refund_no: refund.number,
    refund_id: refund.id,
    refund_status: refund.status,
    ...(refund.status === "SUCCESS" ? { success_time: beijing(refund.created) } : {}),
    ...(mainland ? { user_received_account: "支付用户零钱" } : { recv_account: "Balance of the payer" }),
    amount: {
      total: trade.amount,
      refund: refund.amount,
      payer_total: trade.amount,
      payer_refund: refund.amount,
      ...(mainland ? {} : { currency: trade.currency, payer_currency: "CNY" }),
    },
  });

  const isAuthorized = (received: Received) =>
    Effect.gen(function* () {
      const fields = authorizationOf(received.headers["authorization"] ?? "");
      if (Option.isNone(fields)) return false;
      const { mchid = "", nonce_str = "", serial_no = "", signature = "", timestamp = "" } = fields.value;
      const now = (yield* Clock.currentTimeMillis) / 1000;
      if (mchid !== merchantId || serial_no !== keys.merchantSerial || nonce_str === "") return false;
      if (!/^\d+$/.test(timestamp) || Math.abs(now - globalThis.Number(timestamp)) > tolerance) return false;
      const message = `${received.method}\n${received.url.pathname}${received.url.search}\n${timestamp}\n${nonce_str}\n${received.body}\n`;
      return yield* Result.match(Base64.decode(signature), {
        onFailure: () => Effect.succeed(false),
        onSuccess: (bytes) => signer.verify(merchantKey, bytes, utf8(message)).pipe(Effect.orElseSucceed(() => false)),
      });
    });

  const certificates = Effect.gen(function* () {
    if (byPublicKey) {
      return yield* failure(404, "RESOURCE_NOT_EXISTS", "无可用的平台证书，请在商户平台-API安全申请使用微信支付公钥");
    }
    return yield* reply(200, {
      data: [
        {
          serial_no: platformSerial,
          effective_time: "2020-01-01T08:00:00+08:00",
          expire_time: "2050-01-01T07:59:59+08:00",
          encrypt_certificate: yield* encrypted(keys.platformCertificate, "certificate"),
        },
      ],
    });
  });

  const order = (received: Received, page: boolean) =>
    Effect.gen(function* () {
      const ordered = readJson(Ordered, received.body);
      if (Option.isNone(ordered)) return yield* failure(400, "PARAM_ERROR", "输入源“/body”映射到值字段失败");
      const {
        amount,
        description,
        merchant_category_code,
        notify_url,
        out_trade_no,
        scene_info,
        time_expire,
        trade_type,
      } = ordered.value;
      if (!isIdentity(ordered.value)) return yield* failure(400, "APPID_MCHID_NOT_MATCH", "AppID和mch_id不匹配");
      if (!/^[0-9A-Za-z_\-|*]{6,32}$/.test(out_trade_no))
        return yield* failure(400, "PARAM_ERROR", "out_trade_no 格式错误");
      if (
        Array.fromIterable(description).length > 127 ||
        /[\u{10000}-\u{10FFFF}]/u.test(description) ||
        description === ""
      ) {
        return yield* failure(400, "PARAM_ERROR", "description 格式错误");
      }
      if (time_expire !== undefined && !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/.test(time_expire)) {
        return yield* failure(400, "PARAM_ERROR", "time_expire 格式错误");
      }
      const notifyUrl = URL.parse(notify_url);
      if (notifyUrl === null || notifyUrl.protocol !== "https:" || notifyUrl.search !== "") {
        return yield* failure(400, "PARAM_ERROR", "notify_url 格式错误");
      }
      if (amount.total <= 0 || amount.currency !== currency)
        return yield* failure(400, "PARAM_ERROR", "amount 格式错误");
      if (!mainland && (merchant_category_code === undefined || trade_type !== (page ? "MWEB" : "NATIVE"))) {
        return yield* failure(400, "PARAM_ERROR", "merchant_category_code or trade_type is wrong");
      }
      if (page && (scene_info === undefined || (mainland && scene_info.h5_info === undefined))) {
        return yield* failure(400, "PARAM_ERROR", "scene_info 格式错误");
      }
      if (page && !options.h5)
        return yield* failure(403, "NO_AUTH", "商户号该产品权限未开通，请前往商户平台>产品中心检查后重试");
      if ((yield* Ref.get(book)).trades.has(out_trade_no))
        return yield* failure(403, "OUT_TRADE_NO_USED", "商户订单号重复");
      const code = page
        ? `https://wx.tenpay.com/cgi-bin/mmpayweb-bin/checkmweb?prepay_id=wx${yield* digits(24)}&package=${yield* digits(10)}`
        : `weixin://wxpay/bizpayurl?pr=${Hex.encode(yield* random.randomBytes(5))}`;
      const trade: Trade = {
        number: out_trade_no,
        page,
        code,
        amount: amount.total,
        currency: amount.currency,
        description,
        notifyUrl: notify_url,
        created: yield* Clock.currentTimeMillis,
        state: "NOTPAY",
        reference: null,
        paid: null,
      };
      yield* Ref.update(book, ({ refunds, trades }) => ({ refunds, trades: new Map(trades).set(out_trade_no, trade) }));
      return yield* reply(200, page ? (mainland ? { h5_url: code } : { mweb_url: code }) : { code_url: code });
    });

  const find = (by: string, number: string) =>
    Effect.map(Ref.get(book), ({ trades }) =>
      by === "out-trade-no"
        ? Option.fromNullishOr(trades.get(number))
        : Array.findFirst(Array.fromIterable(trades.values()), ({ reference }) => reference === number),
    );

  const query = (received: Received, by: string, number: string) =>
    Effect.gen(function* () {
      const asked = Record.fromEntries(received.url.searchParams);
      if (!isOwner(asked)) return yield* failure(400, "PARAM_ERROR", "mchid 格式错误");
      const trade = yield* find(by, number);
      if (Option.isNone(trade)) return yield* failure(404, "ORDER_NOT_EXIST", "订单不存在");
      return yield* reply(200, transaction(trade.value));
    });

  const close = (received: Received, number: string) =>
    Effect.gen(function* () {
      const given = readJson(Identity, received.body);
      if (Option.isNone(given) || !isOwner(given.value)) return yield* failure(400, "PARAM_ERROR", "mchid 格式错误");
      const trade = (yield* Ref.get(book)).trades.get(number);
      if (trade === undefined) return yield* failure(404, "ORDER_NOT_EXIST", "订单不存在");
      if (trade.state === "SUCCESS" || trade.state === "REFUND") {
        return yield* mainland ? failure(403, "TRADE_ERROR", "订单已支付") : failure(400, "ORDERPAID", "Order paid");
      }
      const now = yield* Clock.currentTimeMillis;
      if (!mainland && now - trade.created < 5 * 60 * 1000) {
        return yield* failure(400, "INVALID_REQUEST", "The order cannot be closed within 5 minutes of its creation");
      }
      yield* Ref.update(book, ({ refunds, trades }) => ({
        refunds,
        trades: new Map(trades).set(number, { ...trade, state: "CLOSED" }),
      }));
      return yield* reply(204, null);
    });

  /** The answer to a refund, which outside mainland China does not tell how it ends. */
  const taken = (made: Refund, trade: Trade): Schema.Json =>
    mainland
      ? {
          refund_id: made.id,
          out_refund_no: made.number,
          transaction_id: trade.reference ?? "",
          out_trade_no: trade.number,
          channel: "ORIGINAL",
          user_received_account: "支付用户零钱",
          create_time: beijing(made.created),
          status: made.status,
          funds_account: "AVAILABLE",
          amount: {
            total: trade.amount,
            refund: made.amount,
            payer_total: trade.amount,
            payer_refund: made.amount,
            settlement_refund: made.amount,
            settlement_total: trade.amount,
            discount_refund: 0,
            currency: "CNY",
          },
        }
      : {
          id: made.id,
          out_refund_no: made.number,
          create_time: beijing(made.created),
          amount: {
            refund: made.amount,
            currency: trade.currency,
            payer_refund: Math.round(made.amount * 0.92),
            payer_currency: "CNY",
            settlement_refund: made.amount,
            settlement_currency: trade.currency,
            exchange_rate: { type: "SETTLEMENT_RATE", rate: 92_000_000 },
          },
        };

  const refund = (received: Received) =>
    Effect.gen(function* () {
      const asked = readJson(Refunding, received.body);
      if (Option.isNone(asked)) return yield* failure(400, "PARAM_ERROR", "输入源“/body”映射到值字段失败");
      const { amount, notify_url, out_refund_no, out_trade_no, transaction_id } = asked.value;
      if (!mainland && !isIdentity(asked.value)) return yield* failure(400, "PARAM_ERROR", "mchid 格式错误");
      if (!/^[0-9A-Za-z_\-|*@]{1,64}$/.test(out_refund_no))
        return yield* failure(400, "PARAM_ERROR", "out_refund_no 格式错误");
      const found = yield* transaction_id === undefined
        ? find("out-trade-no", out_trade_no ?? "")
        : find("id", transaction_id);
      if (Option.isNone(found) || found.value.reference === null) {
        return yield* failure(404, "RESOURCE_NOT_EXISTS", "订单号不存在");
      }
      const trade = found.value;
      const { refunds } = yield* Ref.get(book);
      const others = Array.filter(Array.fromIterable(refunds.values()), (other) => other.trade === trade.number);
      // The same number of a refund pays back once.
      const again = Array.findFirst(others, ({ number }) => number === out_refund_no);
      if (Option.isSome(again)) return yield* reply(200, taken(again.value, trade));
      if (amount.total !== trade.amount || amount.currency !== trade.currency) {
        return yield* failure(400, "PARAM_ERROR", "amount 与原订单不符");
      }
      const before = Array.reduce(
        Array.filter(others, ({ status }) => status !== "CLOSED"),
        0,
        (sum, other) => sum + other.amount,
      );
      if (amount.refund <= 0 || before + amount.refund > trade.amount) {
        return yield* failure(400, "INVALID_REQUEST", "退款金额超过订单可退金额");
      }
      const made: Refund = {
        id: `50${yield* digits(27)}`,
        number: out_refund_no,
        trade: trade.number,
        amount: amount.refund,
        status: mainland && options.refunds === "now" ? "SUCCESS" : "PROCESSING",
        created: yield* Clock.currentTimeMillis,
        notifyUrl: notify_url ?? null,
      };
      yield* Ref.update(book, (current) => ({
        refunds: new Map(current.refunds).set(made.id, made),
        trades: new Map(current.trades).set(trade.number, { ...trade, state: "REFUND" }),
      }));
      return yield* reply(200, taken(made, trade));
    });

  const route = (received: Received): Effect.Effect<Reply> => {
    const { pathname } = received.url;
    const certificatesPath = mainland ? "/v3/certificates" : "/v3/global/certificates";
    const refundsPath = mainland ? "/v3/refund/domestic/refunds" : "/v3/global/refunds";
    const pagePath = mainland ? `${prefix}/h5` : `${prefix}/mweb`;
    const asked = String.match(new RegExp(`^${prefix}/(out-trade-no|id)/(\\w+)$`))(pathname);
    const closing = String.match(new RegExp(`^${prefix}/out-trade-no/(\\w+)/close$`))(pathname);
    if (received.method === "GET" && pathname === certificatesPath) return certificates;
    if (received.method === "POST" && pathname === `${prefix}/native`) return order(received, false);
    if (received.method === "POST" && pathname === pagePath) return order(received, true);
    if (received.method === "GET" && Option.isSome(asked))
      return query(received, asked.value[1] ?? "", asked.value[2] ?? "");
    if (received.method === "POST" && Option.isSome(closing)) return close(received, closing.value[1] ?? "");
    if (received.method === "POST" && pathname === refundsPath) return refund(received);
    return failure(404, "RESOURCE_NOT_EXISTS", "资源不存在");
  };

  const answer = (received: Received): Effect.Effect<Reply> =>
    Effect.gen(function* () {
      if (received.url.host !== host || !received.isVerified) return { status: 404, body: null };
      // WeChat Pay does not sign what it refuses for a wrong signature.
      if (!(yield* isAuthorized(received))) {
        const body = yield* writeJson({ code: "SIGN_ERROR", message: "签名错误" });
        return { status: 401, headers: { "content-type": "application/json" }, body };
      }
      return yield* route(received);
    });

  const pay = (number: string) =>
    Effect.gen(function* () {
      const before = (yield* Ref.get(book)).trades.get(number);
      if (before === undefined || before.state === "CLOSED")
        return yield* Effect.die(`Trade ${number} cannot be paid.`);
      const trade =
        before.state === "NOTPAY"
          ? {
              ...before,
              state: "SUCCESS" as const,
              reference: `4200${yield* digits(24)}`,
              paid: yield* Clock.currentTimeMillis,
            }
          : before;
      yield* Ref.update(book, ({ refunds, trades }) => ({ refunds, trades: new Map(trades).set(number, trade) }));
      return yield* tell(trade.notifyUrl, "TRANSACTION.SUCCESS", transaction({ ...trade, state: "SUCCESS" }));
    });

  const settle = (id: string, status: "SUCCESS" | "ABNORMAL" | "CLOSED") =>
    Effect.gen(function* () {
      const { refunds, trades } = yield* Ref.get(book);
      const before = refunds.get(id);
      const trade = before === undefined ? undefined : trades.get(before.trade);
      if (before === undefined || trade === undefined) return yield* Effect.die(`There is no refund ${id}.`);
      const settled = { ...before, status };
      yield* Ref.update(book, (current) => ({ ...current, refunds: new Map(current.refunds).set(id, settled) }));
      return yield* tell(settled.notifyUrl ?? trade.notifyUrl, `REFUND.${status}`, refundOf(settled, trade));
    });

  return {
    settings,
    answer,
    waiting: Effect.map(Ref.get(book), ({ trades }) =>
      Array.map(
        Array.filter(Array.fromIterable(trades.values()), ({ state }) => state === "NOTPAY"),
        (trade): Waiting => ({
          trade: trade.number,
          code: trade.page ? null : trade.code,
          amount: decimal(trade.amount),
          currency: trade.currency,
          subject: trade.description,
        }),
      ),
    ),
    pay,
    refunds: Effect.map(Ref.get(book), ({ refunds }) =>
      Array.map(Array.fromIterable(refunds.values()), ({ amount, id, status }) => ({ id, amount, status })),
    ),
    settle,
    tell,
  } satisfies Channel;
});

/** WeChat Pay in mainland China, which signs with the public key of the merchant and has approved H5 payment. */
export const make = channel({ region: "mainland", signing: "publicKey", h5: true, refunds: "now" });

/** WeChat Pay outside mainland China, for a merchant of its own that prices in USD. */
export const makeGlobal = channel({ region: "global", signing: "certificate", h5: true, refunds: "later" });
