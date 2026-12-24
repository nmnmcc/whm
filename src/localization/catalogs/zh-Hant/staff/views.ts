import type { StaffTexts } from "../../en/staff/index.ts";

export const views: StaffTexts["views"] = {
  save: "儲存目前檢視",
  add: "儲存檢視",
  edit: "編輯檢視",
  name: "名稱",
  conditions: "條件",
  condition: "條件",
  value: "值",
  more: "新增條件",
  others: "還限定於某一筆記錄，例如某個客戶",
  matches: "符合",
  readers: "可見範圍",
  reader: { Self: "僅自己", Everyone: "全部員工", Role: "某個角色" },
  role: "角色",
  watch: "有新的符合項目時寄送郵件",
  watchHint: "每小時最多一次",
  question: (name) => `刪除檢視「${name}」`,
  consequence: "其中的記錄會保留",
};
