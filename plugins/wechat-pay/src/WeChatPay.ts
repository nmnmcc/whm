/**
 * WeChat Pay for merchants in mainland China, in CNY. On a computer the
 * customer scans a code of Native payment. On a telephone, H5 payment hands
 * the browser on to WeChat, if WeChat Pay approved it for the merchant.
 *
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012791877
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012791834
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012791880
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012791883
 */
import { Domain, Failure, Gateway, Http, Money, Setting } from "@nmnmcc/wsctl/plugin";
import { Effect, Option, Schema } from "effect";

import * as ApiV3 from "./ApiV3.ts";
import * as Driver from "./Driver.ts";

const host = "https://api.mch.weixin.qq.com";

const CNY = Domain.CurrencyCode.make("CNY");

const Transaction = Schema.Struct({
  mchid: Schema.String,
  out_trade_no: Schema.String,
  transaction_id: Schema.optionalKey(Schema.String),
  trade_state: Schema.String,
  amount: Schema.optionalKey(
    Schema.Struct({
      total: Schema.optionalKey(Money.Amount.Amount),
      currency: Schema.optionalKey(Domain.CurrencyCode),
    }),
  ),
});

const told = (text: string) =>
  Effect.map(
    ApiV3.decoded(Transaction)(text),
    ({ amount, mchid, out_trade_no, trade_state, transaction_id }): Driver.Told => ({
      merchant: mchid,
      number: out_trade_no,
      state: trade_state,
      reference: transaction_id,
      total: amount?.total,
      currency: amount?.currency,
    }),
  );

/** A refund as the answer to it tells, in which WeChat Pay names its state `status`. */
const Taken = Schema.Struct({
  refund_id: Schema.String,
  transaction_id: Schema.String,
  status: Schema.String,
  amount: Schema.Struct({ refund: Money.Amount.Amount, currency: Domain.CurrencyCode }),
});

/** A refund as a notification tells, in CNY, of which it does not write the currency. */
const Settled = Schema.Struct({
  mchid: Schema.String,
  refund_id: Schema.String,
  transaction_id: Schema.String,
  refund_status: Schema.String,
  amount: Schema.Struct({ refund: Money.Amount.Amount }),
});

const settings = Schema.Struct({
  appId: Setting.Line,
  merchantId: Setting.Line,
  certificateSerial: Setting.Line,
  privateKey: Setting.SecretText,
  apiV3Key: Setting.Secret,
  publicKeyId: Setting.OptionalLine,
  publicKey: Setting.OptionalLine,
  h5: Setting.Flag,
});

/** Both or neither: without the public key, WeChat Pay signs with its platform certificates. */
const publicKeyOf = (id: string, text: string) =>
  id === "" && text === ""
    ? Effect.succeedNone
    : id === "" || text === ""
      ? Failure.refused("The WeChat Pay public key and its ID are entered together.")
      : Effect.succeedSome({ id, text });

export const wechatPay = Gateway.make({
  settings,
  means: "online",
  open: ({ apiV3Key, appId, certificateSerial, h5, merchantId, privateKey, publicKey, publicKeyId }) =>
    Effect.gen(function* () {
      const api = yield* ApiV3.connect({
        host,
        certificates: "/v3/certificates",
        merchantId,
        certificateSerial,
        privateKey,
        apiV3Key,
        publicKey: yield* publicKeyOf(publicKeyId, publicKey),
      });
      return yield* Driver.make({
        module: "wechat-pay",
        merchant: merchantId,
        currency: CNY,
        h5,
        api,
        order: ({ description, expires, ip, trade }) => {
          const body = {
            appid: appId,
            mchid: merchantId,
            description,
            out_trade_no: trade.number,
            time_expire: expires,
            notify_url: trade.notifyUrl,
            amount: { total: trade.amount, currency: trade.currency },
          };
          return Option.match(ip, {
            onNone: () =>
              Effect.map(
                api.call("POST", "/v3/pay/transactions/native", body, Schema.Struct({ code_url: Schema.String })),
                ({ code_url }) => code_url,
              ),
            onSome: (address) =>
              Effect.map(
                api.call(
                  "POST",
                  "/v3/pay/transactions/h5",
                  { ...body, scene_info: { payer_client_ip: address, h5_info: { type: "Wap" } } },
                  Schema.Struct({ h5_url: Schema.String }),
                ),
                ({ h5_url }) => h5_url,
              ),
          });
        },
        close: (number) =>
          Effect.map(
            api.exchange(
              "POST",
              `/v3/pay/transactions/out-trade-no/${number}/close`,
              Option.some({ mchid: merchantId }),
            ),
            Http.isSuccess,
          ),
        query: (by, number) =>
          api.exchange("GET", `/v3/pay/transactions/${by}/${number}?mchid=${encodeURIComponent(merchantId)}`),
        told,
        refund: ({ amount, currency, notifyUrl, number, payment, total }) =>
          Effect.map(
            api.call(
              "POST",
              "/v3/refund/domestic/refunds",
              {
                transaction_id: payment,
                out_refund_no: number,
                ...Option.match(notifyUrl, { onNone: () => ({}), onSome: (url) => ({ notify_url: url }) }),
                amount: { refund: amount, total, currency },
              },
              Taken,
            ),
            (taken): Driver.Refunded => ({
              merchant: merchantId,
              payment: taken.transaction_id,
              reference: taken.refund_id,
              status: taken.status,
              amount: taken.amount.refund,
              currency: taken.amount.currency,
            }),
          ),
        refunded: (text) =>
          Effect.map(ApiV3.decoded(Settled)(text), (settled): Driver.Refunded => ({
            merchant: settled.mchid,
            payment: settled.transaction_id,
            reference: settled.refund_id,
            status: settled.refund_status,
            amount: settled.amount.refund,
            currency: CNY,
          })),
      });
    }),
});
