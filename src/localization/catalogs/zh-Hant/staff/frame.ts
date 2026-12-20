import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    customers: "客戶",
    sales: "銷售",
    billing: "帳務",
    support: "支援",
    content: "內容",
    catalog: "產品目錄",
    setup: "設定",
    reports: "報表",
    logs: "紀錄",
  },
  /** The button that leads to whatever staff make every day. */
  create: "新增",
  waiting: (count) => `待處理：${count}`,
};
