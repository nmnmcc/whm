import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("ja");

export const connections: StaffTexts["connections"] = {
  type: "種類",
  service: "サービス",
  kinds: {
    gateway: "決済",
    registrar: "ドメイン",
    mail: "メール",
    hook: "通知",
    signIn: "ログイン",
    accessPoint: "電子請求書",
    authority: "税",
  },
  states: { good: "正常", failing: "接続失敗中", waits: "許可待ち", off: "無効" },
  problems: "異常",
  allOff: "無効",
  find: "名前またはサービス",
  lastDays: (count) => plural(count, { other: `過去 ${count.text} 日` }),
  days: {
    good: (count) => plural(count, { other: `失敗のない日 ${count.text} 日` }),
    failed: (count) => plural(count, { other: `失敗のあった日 ${count.text} 日` }),
    unused: (count) => plural(count, { other: `利用のない日 ${count.text} 日` }),
  },
  succeededAt: "最後の成功",
  test: "テスト",
  testAll: "すべてテスト",
  works: (name) => `${name} は正常に接続しています`,
  fails: (name) => `${name} に接続できません`,
  sent: "テストを送信しました",
  untried: (name) => `${name} にはテストがありません`,
  tested: (count) => plural(count, { other: `${count.text} 件の接続をテストしました` }),
  none: "接続はありません",
  credentials: "必要な情報",
  mailAccess: "パスワード、API キー、または許可",
  address: "アドレス",
  existing: "接続済み",
  add: "設定",
};
