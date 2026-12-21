import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    overview: "概览",
    customers: "客户",
    sales: "销售",
    billing: "账务",
    support: "支持",
    catalog: "产品目录",
    setup: "配置",
    reports: "报表",
  },
  /** The button that leads to whatever staff make every day. */
  create: "新建",
  waiting: (count) => `待处理：${count}`,
  closed: "客户页面已关闭。",
};
