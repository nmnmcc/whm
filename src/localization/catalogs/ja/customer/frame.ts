import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  areas: {
    services: "サービス",
    domains: "ドメイン",
    billing: "ご請求",
    support: "サポート",
    account: "アカウント",
  },
  terms: "利用規約",
  switchAccount: "アカウントの切り替え",
  privacy: "プライバシーポリシー",
  others: {
    title: "外部サービス",
    text: (company: string, names: string) =>
      `${company} は、このサイトで ${names} を利用したいと考えています。これらのサービスは Cookie を保存し、閲覧したページを把握する場合があります。`,
    allow: "許可する",
    decline: "拒否する",
    choose: "プライバシー設定",
  },
  closed: {
    title: "ただいまメンテナンス中です",
    text: "メンテナンスのため、ページを閉じています。後でもう一度アクセスしてください。",
    toOthers: "このページは現在スタッフにのみ表示されています。顧客向けページは閉じています。",
  },
  issues: {
    since: (moment: string): string => `${moment} から`,
    planned: (moment: string): string => `${moment} から予定`,
    close: (issue: string): string => `お知らせを閉じる：${issue}`,
  },
  unverified: "お送りしたメールのリンクから、メールアドレスの確認をお願いします。",
  sendAgain: "リンクを再送する",
  sent: "リンクを送信しました。",
  stopActing: "お客様情報に戻る",
  acting: (staff: string, customer: string) =>
    `${staff} が ${customer} 様の代わりに操作しています。ここでの操作は、すべてスタッフによるものとして記録されます。`,
};
