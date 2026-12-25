import type { StaffTexts } from "../../en/staff/index.ts";

export const entrance: StaffTexts["entrance"] = {
  installation: {
    administrator: "管理者",
    company: "会社",
    pagesIn: "管理画面の言語",
    vat: "付加価値税",
    noVat: "なし",
    setUp: "設定する",
    left: (time) => `リンクの残り時間：${time}`,
    expired: "リンクの期限切れ",
    unknown: "無効なリンク",
    isDone: "wsctl は設定済み",
    since: "期限",
    next: "新しいリンク",
    hourly: "サーバーのログ、1 時間ごと",
    log: "Docker のログ",
  },
  joining: {
    madeBy: "作成者",
    role: "役割",
    until: "有効期限",
    withAuthenticator: "パスワードと認証アプリ",
    accept: "承諾する",
  },
};
