import type { StaffTexts } from "../../en/staff/index.ts";

export const views: StaffTexts["views"] = {
  save: "現在のビューを保存",
  add: "ビューを保存",
  edit: "ビューを編集",
  name: "名前",
  conditions: "条件",
  condition: "条件",
  value: "値",
  more: "条件を追加",
  others: "特定の顧客など 1 件にも絞り込み済み",
  matches: "一致",
  readers: "公開範囲",
  reader: { Self: "自分のみ", Everyone: "スタッフ全員", Role: "特定の役割" },
  role: "役割",
  watch: "新しい一致をメールで受け取る",
  watchHint: "最大で 1 時間に 1 回",
  question: (name) => `ビュー「${name}」を削除`,
  consequence: "含まれるデータは残ります",
};
