import type { Count } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  about: (company: string): string => `${company} の商品とサポート`,
  waiting: {
    title: "未対応",
    pay: (amount: string): string => `未払い ${amount}`,
    overdue: (day: string): string => `${day}から延滞`,
    partOverdue: (amount: string, day: string): string => `うち ${amount} は${day}から延滞`,
    domains: (n: Count): string => `期限の近いドメイン ${n.text} 件`,
    until: (day: string): string => `登録期限：${day}`,
    renew: "更新",
    tickets: (n: Count): string => `回答済みのお問い合わせ ${n.text} 件`,
    read: "読む",
    quotes: (n: Count): string => `未回答の見積書 ${n.text} 件`,
    consider: "読む",
    ended: "お支払い方法の有効期限切れ",
    more: (n: Count): string => `ほか ${n.text} 件`,
  },
  due: (day: string): string => `お支払い期限：${day}`,
  wasDue: (day: string): string => `お支払い期限（${day}）を過ぎています`,
  allQuotes: "すべての見積書",
  validUntil: (day: string): string => `有効期限：${day}`,
  allServices: "すべてのサービス",
  allTickets: "すべてのお問い合わせ",
  offers: "商品",
  allOffers: "すべて",
};
