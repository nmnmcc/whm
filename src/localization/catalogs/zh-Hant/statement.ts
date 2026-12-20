import { CreditReason } from "#domain/Credit";

import type { Messages } from "../../Messages.ts";
import { credit } from "./records.ts";

export const statement: Messages["statement"] = {
  title: "對帳單",
  addressee: "客戶",
  period: "期間",
  opening: "期初應付",
  closing: "期末應付",
  debit: "應付",
  credit: "已付或減免",
  balance: "累計應付",
  inFavour: "累計應付為負數時，該金額是您的餘額。",
  empty: "這段期間內沒有變動。",
  change: (format) => ({
    Invoiced: ({ invoice: n }) => `帳單 ${n}`,
    Cancelled: ({ invoice: n }) => `帳單 ${n} 已取消`,
    Paid: ({ invoice: n }) => `帳單 ${n} 的付款`,
    PaidBack: ({ invoice: n }) => `帳單 ${n} 的退款`,
    Reduced: ({ invoice: n }) => `帳單 ${n} 減免`,
    Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
  }),
};
