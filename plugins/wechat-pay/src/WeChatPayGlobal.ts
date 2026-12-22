/**
 * WeChat Pay for merchants outside mainland China, directly or as
 * sub-merchants of an institution, in the pricing currency of the merchant
 * ID. Customers pay in CNY or in the currency of their wallet, and WeChat Pay
 * converts; the trade and its refunds stay in the pricing currency. On a
 * computer the customer scans a code of Native payment; on a telephone, H5
 * payment (MWEB) hands the browser on to WeChat, if WeChat Pay approved it.
 *
 * @see https://pay.weixin.qq.com/doc/global/v3/en/4012356478
 * @see https://pay.weixin.qq.com/doc/global/v3/en/4012356554
 * @see https://pay.weixin.qq.com/doc/global/v3/en/4012356480
 * @see https://pay.weixin.qq.com/doc/global/v3/en/4012357291
 */
import { Domain, Failure, Gateway, Http, Money, Setting } from "@nmnmcc/wsctl/plugin";
import { Effect, Option, Schema, String } from "effect";

import * as ApiV3 from "./ApiV3.ts";
import * as Driver from "./Driver.ts";

const host = "https://apihk.mch.weixin.qq.com";

/** Whose a trade is: a merchant of its own, or a sub-merchant of an institution. */
const Owner = Schema.Struct({
  mchid: Schema.optionalKey(Schema.String),
  sp_mchid: Schema.optionalKey(Schema.String),
  sub_mchid: Schema.optionalKey(Schema.String),
});

const ownerOf = ({ mchid = "", sp_mchid, sub_mchid }: typeof Owner.Type): string =>
  sp_mchid === undefined || sub_mchid === undefined ? mchid : `${sp_mchid}/${sub_mchid}`;

/** WeChat Pay names its number of a trade `id` here. */
const Transaction = Schema.Struct({
  ...Owner.fields,
  out_trade_no: Schema.String,
  id: Schema.optionalKey(Schema.String),
  trade_state: Schema.String,
  amount: Schema.optionalKey(
    Schema.Struct({
      total: Schema.optionalKey(Money.Amount.Amount),
      currency: Schema.optionalKey(Domain.CurrencyCode),
    }),
  ),
});

/** WeChat Pay answers a refund before it knows how it ends, and names its number `id` there. */
const Taken = Schema.Struct({
  id: Schema.String,
  amount: Schema.Struct({ refund: Money.Amount.Amount, currency: Domain.CurrencyCode }),
});

const Settled = Schema.Struct({
  ...Owner.fields,
  refund_id: Schema.String,
  transaction_id: Schema.String,
  refund_status: Schema.String,
  amount: Schema.Struct({ refund: Money.Amount.Amount, currency: Domain.CurrencyCode }),
});

const settings = Schema.Struct({
  appId: Setting.Line,
  merchantId: Setting.Line,
  subMerchantId: Setting.OptionalLine,
  certificateSerial: Setting.Line,
  privateKey: Setting.SecretText,
  apiV3Key: Setting.Secret,
  currency: Setting.Line,
  merchantCategoryCode: Setting.Line,
  h5: Setting.Flag,
});

export const wechatPayGlobal = Gateway.make({
  settings,
  means: "online",
  open: ({
    apiV3Key,
    appId,
    certificateSerial,
    currency: priced,
    h5,
    merchantCategoryCode,
    merchantId,
    privateKey,
    subMerchantId,
  }) =>
    Effect.gen(function* () {
      const pricing = yield* Schema.decodeEffect(Domain.CurrencyCode)(String.toUpperCase(priced)).pipe(
        Effect.catch(() => Failure.refused(`${priced} is not the code of a currency, such as HKD.`)),
      );
      if (!/^\d{4}$/.test(merchantCategoryCode)) {
        return yield* Failure.refused("The merchant category code has four digits.");
      }
      const api = yield* ApiV3.connect({
        host,
        certificates: "/v3/global/certificates",
        merchantId,
        certificateSerial,
        privateKey,
        apiV3Key,
        publicKey: Option.none(),
      });
      const institution = subMerchantId !== "";
      const merchant = institution ? { sp_mchid: merchantId, sub_mchid: subMerchantId } : { mchid: merchantId };
      const identity = institution ? { ...merchant, sp_appid: appId } : { ...merchant, appid: appId };
      const asking = new URLSearchParams(merchant).toString();
      return yield* Driver.make({
        module: "wechat-pay-global",
        merchant: ownerOf(merchant),
        currency: pricing,
        h5,
        api,
        order: ({ description, expires, ip, trade }) => {
          const body = {
            ...identity,
            out_trade_no: trade.number,
            notify_url: trade.notifyUrl,
            description,
            time_expire: expires,
            merchant_category_code: merchantCategoryCode,
            amount: { total: trade.amount, currency: trade.currency },
          };
          return Option.match(ip, {
            onNone: () =>
              Effect.map(
                api.call(
                  "POST",
                  "/v3/global/transactions/native",
                  { ...body, trade_type: "NATIVE" },
                  Schema.Struct({ code_url: Schema.String }),
                ),
                ({ code_url }) => code_url,
              ),
            onSome: (address) =>
              Effect.map(
                api.call(
                  "POST",
                  "/v3/global/transactions/mweb",
                  { ...body, trade_type: "MWEB", scene_info: { payer_client_ip: address } },
                  Schema.Struct({ mweb_url: Schema.String }),
                ),
                ({ mweb_url }) => mweb_url,
              ),
          });
        },
        // WeChat Pay closes no trade in the first five minutes. It stays open, and is booked if it is paid.
        close: (number) =>
          Effect.map(
            api.exchange("POST", `/v3/global/transactions/out-trade-no/${number}/close`, Option.some(merchant)),
            Http.isSuccess,
          ),
        query: (by, number) => api.exchange("GET", `/v3/global/transactions/${by}/${number}?${asking}`),
        told: (text) =>
          Effect.map(ApiV3.decoded(Transaction)(text), (transaction): Driver.Told => ({
            merchant: ownerOf(transaction),
            number: transaction.out_trade_no,
            state: transaction.trade_state,
            reference: transaction.id,
            total: transaction.amount?.total,
            currency: transaction.amount?.currency,
          })),
        refund: ({ amount, currency, notifyUrl, number, payment, total }) =>
          Effect.map(
            api.call(
              "POST",
              "/v3/global/refunds",
              {
                ...identity,
                transaction_id: payment,
                out_refund_no: number,
                ...Option.match(notifyUrl, { onNone: () => ({}), onSome: (url) => ({ notify_url: url }) }),
                amount: { refund: amount, total, currency },
              },
              Taken,
            ),
            (taken): Driver.Refunded => ({
              merchant: ownerOf(merchant),
              payment,
              reference: taken.id,
              status: "PROCESSING",
              amount: taken.amount.refund,
              currency: taken.amount.currency,
            }),
          ),
        refunded: (text) =>
          Effect.map(ApiV3.decoded(Settled)(text), (settled): Driver.Refunded => ({
            merchant: ownerOf(settled),
            payment: settled.transaction_id,
            reference: settled.refund_id,
            status: settled.refund_status,
            amount: settled.amount.refund,
            currency: settled.amount.currency,
          })),
      });
    }),
});
