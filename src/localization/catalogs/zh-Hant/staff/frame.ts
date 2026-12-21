import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    overview: "總覽",
    customers: "客戶",
    sales: "銷售",
    billing: "帳務",
    support: "支援",
    catalog: "產品目錄",
    setup: "設定",
    reports: "報表",
  },
  /** The button that leads to whatever staff make every day. */
  create: "新增",
  waiting: (count) => `待處理：${count}`,
  closed: "客戶頁面已關閉。",
};
