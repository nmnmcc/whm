import { Array, Struct } from "effect";

import { CreditReason } from "#domain/Credit";
import type { Taken } from "#domain/Payments";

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
  fee: (payment) => `付款 ${payment} 的手續費`,
  change: (format) => {
    const names = (invoices: ReadonlyArray<{ readonly invoice: string }>) =>
      format.list(Array.map(invoices, Struct.get("invoice")));
    // What the payment provider took in another currency stands beside what it settled.
    const rated = (taken: Taken | undefined, text: string) =>
      taken === undefined ? text : `${text}（${format.money(taken.amount)}，匯率 ${format.exchangeRate(taken.rate)}）`;
    return {
      Invoiced: ({ invoice: n }) => `帳單 ${n}`,
      Debited: ({ invoice: n, note }) => `帳單 ${n} 的借項通知單 ${note}`,
      Credited: ({ invoice: n, note }) => `帳單 ${n} 的貸項通知單 ${note}`,
      Paid: ({ invoices, taken }) => rated(taken, invoices.length === 0 ? "付款" : `帳單 ${names(invoices)} 的付款`),
      PaidBack: ({ invoices, taken }) =>
        rated(taken, invoices.length === 0 ? "退還給您的款項" : `帳單 ${names(invoices)} 的退款`),
      Struck: ({ invoices, taken }) =>
        rated(taken, invoices.length === 0 ? "付款已沖銷" : `帳單 ${names(invoices)} 的付款已沖銷`),
      Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
    };
  },
};
