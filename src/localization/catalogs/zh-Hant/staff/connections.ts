import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("zh-Hant");

export const connections: StaffTexts["connections"] = {
  type: "類型",
  service: "服務",
  kinds: {
    gateway: "收款",
    registrar: "網域",
    mail: "郵件",
    hook: "通知",
    signIn: "登入",
    accessPoint: "電子帳單",
    authority: "稅",
  },
  states: { good: "正常", failing: "失敗", waits: "等待授權", off: "已停用" },
  problems: "異常",
  allOff: "已停用",
  find: "名稱或服務",
  lastDays: (count) => plural(count, { other: `最近 ${count.text} 天` }),
  days: {
    good: (count) => plural(count, { other: `${count.text} 天無失敗` }),
    failed: (count) => plural(count, { other: `${count.text} 天有失敗` }),
    unused: (count) => plural(count, { other: `${count.text} 天未使用` }),
  },
  succeededAt: "上次成功",
  test: "測試",
  testAll: "全部測試",
  works: (name) => `${name} 連接正常`,
  fails: (name) => `${name} 連接失敗`,
  sent: "測試已傳送",
  untried: (name) => `${name} 沒有可用的測試`,
  tested: (count) => plural(count, { other: `已測試 ${count.text} 個連接` }),
  none: "沒有連接",
  credentials: "憑證",
  mailAccess: "密碼、API 金鑰或授權",
  address: "地址",
  existing: "已有",
  add: "設定",
};
