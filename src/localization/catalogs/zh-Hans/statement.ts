import { Array, Struct } from "effect";

import { CreditReason } from "#domain/Credit";
import type { Taken } from "#domain/Payments";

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
  fee: (payment) => `付款 ${payment} 的手续费`,
  change: (format) => {
    const names = (invoices: ReadonlyArray<{ readonly invoice: string }>) =>
      format.list(Array.map(invoices, Struct.get("invoice")));
    // What the payment provider took in another currency stands beside what it settled.
    const rated = (taken: Taken | undefined, text: string) =>
      taken === undefined ? text : `${text}（${format.money(taken.amount)}，汇率 ${format.exchangeRate(taken.rate)}）`;
    return {
      Invoiced: ({ invoice: n }) => `账单 ${n}`,
      Debited: ({ invoice: n, note }) => `账单 ${n} 的借项通知单 ${note}`,
      Credited: ({ invoice: n, note }) => `账单 ${n} 的贷项通知单 ${note}`,
      Paid: ({ invoices, taken }) => rated(taken, invoices.length === 0 ? "付款" : `账单 ${names(invoices)} 的付款`),
      PaidBack: ({ invoices, taken }) =>
        rated(taken, invoices.length === 0 ? "退还给您的款项" : `账单 ${names(invoices)} 的退款`),
      Struck: ({ invoices, taken }) =>
        rated(taken, invoices.length === 0 ? "付款已冲销" : `账单 ${names(invoices)} 的付款已冲销`),
      Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
    };
  },
};
