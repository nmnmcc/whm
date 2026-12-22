import type { Count } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  welcome: (company: string): string => `${company} へようこそ`,
  about: (company: string): string =>
    `${company} の商品のご注文、ご利用中のサービスの管理、サポートへのお問い合わせができます。`,
  hello: (name: string): string => `${name} 様`,
  waiting: {
    title: "ご対応が必要な項目",
    nothing: "現在、ご対応いただくことはありません。",
    pay: (amount: string): string => `${amount} のお支払いが必要です`,
    overdue: (day: string): string => `${day}からお支払い期限を過ぎています`,
    partOverdue: (amount: string, day: string): string => `うち ${amount} は${day}からお支払い期限を過ぎています`,
    domains: (n: Count): string => `更新しないと失効するドメインが ${n.text} 件あります`,
    until: (day: string): string => `登録期限：${day}`,
    renew: "更新",
    tickets: (n: Count): string => `お問い合わせ ${n.text} 件に回答しました`,
    read: "回答を読む",
    quotes: (n: Count): string => `ご返答をお待ちしている見積書が ${n.text} 件あります`,
    consider: "見積書を見る",
    ended: "お支払い方法の有効期限が切れています",
    more: (n: Count): string => `ほか ${n.text} 件`,
  },
  due: (day: string): string => `お支払い期限：${day}`,
  wasDue: (day: string): string => `お支払い期限（${day}）を過ぎています`,
  allQuotes: "すべての見積書",
  validUntil: (day: string): string => `有効期限：${day}`,
  allServices: "すべてのサービス",
  noServices: "ご利用中のサービスはまだありません。ストアをご覧ください。",
  allTickets: "すべてのお問い合わせ",
  noTickets: "お問い合わせはまだありません。",
  offers: "取扱商品",
  allOffers: "すべての商品と料金",
  questions: "お困りですか？",
  helping: "よくあるご質問の答えはヘルプにあります。見つからないときはお問い合わせください。",
  helpOnly: "よくあるご質問の答えはヘルプにあります。",
};
