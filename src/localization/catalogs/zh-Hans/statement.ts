import { CreditReason } from "#domain/Credit";

import type { Messages } from "../../Messages.ts";
import { credit } from "./records.ts";

export const statement: Messages["statement"] = {
  title: "对账单",
  addressee: "客户",
  period: "时间段",
  opening: "期初应付",
  closing: "期末应付",
  debit: "应付",
  credit: "已付或减免",
  balance: "累计应付",
  inFavour: "累计应付为负数时，该金额是您的余额。",
  empty: "这段时间内没有变动。",
  change: (format) => ({
    Invoiced: ({ invoice: n }) => `账单 ${n}`,
    Cancelled: ({ invoice: n }) => `账单 ${n} 已取消`,
    Paid: ({ invoice: n }) => `账单 ${n} 的付款`,
    PaidBack: ({ invoice: n }) => `账单 ${n} 的退款`,
    Reduced: ({ invoice: n }) => `账单 ${n} 减免`,
    Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
  }),
};
