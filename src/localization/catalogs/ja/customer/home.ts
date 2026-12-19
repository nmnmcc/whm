import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  welcome: (company: string): string => `${company} へようこそ`,
  about: (company: string): string =>
    `${company} の商品のご注文、ご利用中のサービスの管理、サポートへのお問い合わせができます。`,
  hello: (name: string): string => `${name} 様`,
  issues: "障害・メンテナンス情報",
  unpaid: "お支払いが必要な請求書",
  allInvoices: "すべての請求書",
  allPaid: "未払いの請求書はありません。",
  due: (day: string): string => `お支払い期限：${day}`,
  wasDue: (day: string): string => `お支払い期限（${day}）を過ぎています`,
  quotes: "お見積書",
  allQuotes: "すべての見積書",
  validUntil: (day: string): string => `有効期限：${day}`,
  ending: "まもなく失効するドメイン",
  allDomains: "すべてのドメイン",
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
