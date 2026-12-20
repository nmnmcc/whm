import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    customers: "顧客",
    sales: "販売",
    billing: "請求",
    support: "サポート",
    content: "コンテンツ",
    catalog: "商品カタログ",
    setup: "設定",
    reports: "レポート",
    logs: "記録",
  },
  /** The button that leads to whatever staff make every day. */
  create: "新規",
  waiting: (count) => `未対応：${count} 件`,
};
