import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    overview: "概要",
    customers: "顧客",
    sales: "販売",
    billing: "請求",
    support: "サポート",
    catalog: "商品カタログ",
    setup: "設定",
    reports: "レポート",
  },
  /** The button that leads to whatever staff make every day. */
  create: "新規",
  waiting: (count) => `未対応：${count} 件`,
  closed: "顧客向けページは閉じています。",
};
