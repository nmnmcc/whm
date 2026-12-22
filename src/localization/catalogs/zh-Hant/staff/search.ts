import type { Count } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

export const search: StaffTexts["search"] = {
  label: "搜尋全部內容",
  keys: "在任何頁面按 / 鍵即可開啟搜尋。",
  found: (count: Count) => `${count.text} 個結果`,
  pages: "頁面",
  cards: "已儲存的信用卡",
  tooShort: "請至少輸入三個字母或兩個漢字。",
  nothing: "沒有找到任何內容。",
  all: "顯示全部結果",
  list: "顯示完整清單",
  what: "客戶和聯絡人可依姓名、公司、電子郵件、電話或稅號尋找，服務可依網域、使用者名稱或 IP 位址尋找，付款可依付款平台的編號尋找，已儲存的信用卡可依末四碼尋找，其他內容可依編號或名稱尋找。wsctl 的錯誤可依顯示的代碼尋找。",
};
