import type { StaffTexts } from "../../en/staff/index.ts";

export const permissions: StaffTexts["permissions"] = {
  everything: "全部內容，包括將來新增的",
  nothing: "暫無",
  areas: {
    customers: "客戶",
    orders: "訂單",
    billing: "帳務",
    services: "服務與網域",
    support: "支援",
    catalog: "產品目錄",
    content: "內容",
    reports: "報表",
    settings: "設定",
    admins: "管理員",
    logs: "紀錄",
  },
  verbs: {
    look: "檢視",
    change: "變更",
    delete: "刪除",
  },
  special: {
    "customers.close": "關閉帳戶",
    "customers.access": "決定誰可以登入、誰接收郵件",
    "customers.act": "以客戶身分操作其帳戶",
    "billing.refunds": "退還付款",
    "billing.disputes": "檢視有爭議的付款",
    "billing.disputes.answer": "提交證據答覆爭議",
    "billing.disputes.close": "放棄爭議",
    "billing.balances": "檢視付款平台的餘額",
    "services.passwords": "檢視和設定密碼與移轉碼，登入控制台",
    "services.commands": "向控制台和註冊商下達操作",
  },
  granted: (area: string, what: string) => `${area}：${what}`,
};
