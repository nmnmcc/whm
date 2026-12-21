import { Array, Struct } from "effect";

import { CreditReason } from "#domain/Credit";
import type { Taken } from "#domain/Payments";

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
  fee: (payment) => `お支払い ${payment} の手数料`,
  change: (format) => {
    const names = (invoices: ReadonlyArray<{ readonly invoice: string }>) =>
      format.list(Array.map(invoices, Struct.get("invoice")));
    // What the payment provider took in another currency stands beside what it settled.
    const rated = (taken: Taken | undefined, text: string) =>
      taken === undefined
        ? text
        : `${text}（${format.money(taken.amount)}、レート ${format.exchangeRate(taken.rate)}）`;
    return {
      Invoiced: ({ invoice: n }) => `請求書 ${n}`,
      Debited: ({ invoice: n, note }) => `請求書 ${n} の追加請求書 ${note}`,
      Credited: ({ invoice: n, note }) => `請求書 ${n} の返還請求書 ${note}`,
      Paid: ({ invoices, taken }) =>
        rated(taken, invoices.length === 0 ? "お支払い" : `請求書 ${names(invoices)} へのお支払い`),
      PaidBack: ({ invoices, taken }) =>
        rated(taken, invoices.length === 0 ? "お客様への払い戻し" : `請求書 ${names(invoices)} の返金`),
      Struck: ({ invoices, taken }) =>
        rated(taken, invoices.length === 0 ? "お支払いの取り消し" : `請求書 ${names(invoices)} へのお支払いの取り消し`),
      Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
    };
  },
};
