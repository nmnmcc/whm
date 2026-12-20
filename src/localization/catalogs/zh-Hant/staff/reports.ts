import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "財務",
    customers: "客戶與銷售",
    operations: "營運",
    logs: "紀錄",
  },
  logs: {
    Health: "需要關注的事項，以及 wsctl 的執行環境。",
    DailyWork: "每日工作每天完成了什麼，以及是否準時執行。",
    Activities: "誰在什麼時候做了什麼。",
    ModuleCalls: "與控制面板、註冊商和付款平台之間的通訊。",
    Mails: "寄出的每封郵件，以及是否送達。",
    IncomingMails: "收到的每封郵件，以及處理結果。",
    Failures: "失敗後等待處理的工作。",
  },
  find: "尋找報表",
  from: "從",
  until: "到",
  present: (value: string) => `截至 ${value}`,
  download: "下載表格（CSV）",
  incomplete: (value: string) => `僅顯示前 ${value} 行，檔案中包含全部內容。`,
  chart: {
    role: "圖表",
    legend: "顯示內容",
    inCurrency: (what: string, currency: string) => `${what}（${currency}）`,
    largest: (value: string) => `僅顯示最大的 ${value} 項，表格中有全部資料。`,
  },
  span: "期間",
  spans: {
    this_month: "本月",
    last_month: "上月",
    this_quarter: "本季",
    this_year: "今年",
    twelve_months: "最近 12 個月",
  },
  byDays: "選擇日期",
  empty: "此期間內沒有資料。",
  change: {
    against: (period: string) => `對比 ${period}`,
    more: (share: string) => `增加 ${share}`,
    less: (share: string) => `減少 ${share}`,
    same: "沒有變化",
    fromNothing: "此前沒有",
  },
};
