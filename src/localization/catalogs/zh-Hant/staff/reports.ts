import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "財務",
    customers: "客戶與銷售",
    operations: "營運",
  },
  find: "尋找報表",
  from: "從",
  until: "到",
  present: (value: string) => `截至 ${value}`,
  download: "下載表格（CSV）",
  incomplete: (value: string) => `僅顯示前 ${value} 行，檔案中包含全部內容。`,
  chart: {
    net: (value: string) => `每月淨收入（${value}）`,
    newCustomers: "每月新客戶",
    orders: "每月訂單",
  },
};
