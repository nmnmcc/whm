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
    projects: "專案",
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
    "services.passwords": "檢視和設定密碼與移轉碼，登入控制台",
    "services.commands": "向控制台和註冊商下達操作",
    "projects.all": "所有專案，而不僅是自己的",
    "projects.create": "建立專案",
    "projects.edit": "編輯專案、其關聯及他人的工時",
    "projects.bill": "按工時計費",
    "settings.panels": "登入伺服器的控制面板",
  },
  granted: (area: string, what: string) => `${area}：${what}`,
};
