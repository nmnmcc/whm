import { CreditReason } from "#domain/Credit";

import type { Messages } from "../../Messages.ts";
import { credit } from "./records.ts";

export const statement: Messages["statement"] = {
  title: "取引明細書",
  addressee: "お客様",
  period: "期間",
  opening: "前期繰越",
  closing: "期末差引残高",
  debit: "ご請求",
  credit: "ご入金・減額",
  balance: "差引残高",
  inFavour: "差引残高がマイナスの場合、その金額はお客様の残高です。",
  empty: "この期間の取引はありません。",
  change: (format) => ({
    Invoiced: ({ invoice: n }) => `請求書 ${n}`,
    Cancelled: ({ invoice: n }) => `請求書 ${n} の取り消し`,
    Paid: ({ invoice: n }) => `請求書 ${n} へのお支払い`,
    PaidBack: ({ invoice: n }) => `請求書 ${n} の返金`,
    Reduced: ({ invoice: n }) => `請求書 ${n} の減額`,
    Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
  }),
};
