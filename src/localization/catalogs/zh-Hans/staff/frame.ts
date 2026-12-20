import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    customers: "客户",
    sales: "销售",
    billing: "账务",
    support: "支持",
    content: "内容",
    catalog: "产品目录",
    setup: "配置",
    reports: "报表",
    logs: "日志",
  },
  /** The button that leads to whatever staff make every day. */
  create: "新建",
  waiting: (count) => `待处理：${count}`,
};
