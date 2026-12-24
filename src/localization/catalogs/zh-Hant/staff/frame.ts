import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  consequences: {
    mails: "郵件",
    suspension: (service: string) => `暫停 ${service}`,
    never: "不暫停",
  },
  related: "相關",
  areas: {
    overview: "工作台",
    customers: "客戶",
    sales: "銷售",
    billing: "帳務",
    support: "支援",
    catalog: "產品",
    operations: "運作",
    reports: "報表",
    setup: "設定",
  },
  groups: {
    notes: "便箋",
    mailing: "群發郵件",
    changes: "變更與取消",
    payments: "收款",
    balances: "餘額與更正",
    files: "檔案",
    extras: "選項與附加服務",
    health: "狀態",
    work: "自動工作",
    records: "紀錄",
  },
  keys: {
    title: "快速鍵",
    list: "清單",
    everywhere: "全域",
    jumps: "跳至",
    next: "下一列",
    previous: "上一列",
    open: "開啟",
    tick: "勾選",
    ends: "首列、末列",
    send: "儲存、傳送",
    control: "Ctrl",
  },
  /** The button that leads to whatever staff make every day. */
  create: "新增",
  nouns: {
    todo: "待辦",
    event: "行程",
    note: "便箋",
  },
  forbidden: {
    needed: "需要的權限",
    address: "網址",
  },
  waiting: (count) => `待處理：${count}`,
  closed: "客戶頁面已關閉",
};
