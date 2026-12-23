import type { Count } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

export const search: StaffTexts["search"] = {
  label: "搜尋全部內容",
  found: (count: Count) => `${count.text} 個結果`,
  pages: "頁面",
  cards: "已儲存的信用卡",
  tooShort: "至少三個字母或兩個漢字",
  nothing: "沒有結果",
  all: "顯示全部結果",
  list: "顯示完整清單",
};
