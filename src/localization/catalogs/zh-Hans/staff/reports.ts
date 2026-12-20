import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "财务",
    customers: "客户与销售",
    operations: "运营",
  },
  find: "查找报表",
  from: "从",
  until: "到",
  present: (value: string) => `截至 ${value}`,
  download: "下载表格（CSV）",
  incomplete: (value: string) => `仅显示前 ${value} 行，文件中包含全部内容。`,
  chart: {
    net: (value: string) => `每月净收入（${value}）`,
    newCustomers: "每月新客户",
    orders: "每月订单",
  },
};
