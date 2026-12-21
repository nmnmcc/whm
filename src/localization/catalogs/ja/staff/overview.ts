import type { StaffTexts } from "../../en/staff/index.ts";

export const overview: StaffTexts["overview"] = {
  waiting: "対応が必要なもの",
  quiet: "対応が必要なものはありません。",
  orders: "確認待ちの注文",
  tickets: "返信待ちのお問い合わせ",
  cancellations: "解約申請",
  services: "未開設のサービス",
  failures: "失敗した処理",
  invoices: "期限を過ぎた請求書",
  running: "ご利用状況",
  activeServices: "有効なサービス",
  activeDomains: "有効なドメイン",
  activeCustomers: "有効な顧客",
  income: "収入",
  today: "今日",
  month: "今月",
  newRelease: {
    title: (version: string) => `wsctl ${version} がリリースされました`,
    about: (running: string, day: string) =>
      `${day} にリリースされました。このインストールは ${running} で動作しています。更新は運用者が行います。手順はマニュアル（英語）の「Updates」をご覧ください。`,
    whatIsNew: "新機能",
  },
};
