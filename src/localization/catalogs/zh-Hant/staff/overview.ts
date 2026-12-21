import type { StaffTexts } from "../../en/staff/index.ts";

export const overview: StaffTexts["overview"] = {
  waiting: "待處理",
  quiet: "沒有待處理的事項，可以歇一歇了。",
  orders: "待審核的訂單",
  tickets: "待回覆的工單",
  cancellations: "取消申請",
  services: "尚未開通的服務",
  failures: "失敗的工作",
  invoices: "逾期帳單",
  running: "運作概況",
  activeServices: "使用中的服務",
  activeDomains: "使用中的網域",
  activeCustomers: "活躍客戶",
  income: "收入",
  today: "今天",
  month: "本月",
  newRelease: {
    title: (version: string) => `wsctl ${version} 已發布`,
    about: (running: string, day: string) =>
      `發布於 ${day}。此安裝執行的是 ${running}。更新由維運人員進行，步驟見手冊（英文）中的「Updates」。`,
    whatIsNew: "新功能",
  },
};
