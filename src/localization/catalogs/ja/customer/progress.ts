import type { CustomerTexts } from "../../en/customer/index.ts";

export const progress: CustomerTexts["progress"] = {
  title: "進行状況",
  task: "作業",
  by: "担当",
  steps: { payment: "お支払い", review: "確認", done: "完了" },
  payment: (amount) => `${amount} のお支払い`,
  review: (order) => `ご注文 ${order} の確認`,
  domain: (target) => `ドメインを ${target} に向ける設定`,
  waiting: "未着手",
  missing: "未入力",
  underWay: "進行中",
  done: "完了",
};
