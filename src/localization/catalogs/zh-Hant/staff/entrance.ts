import type { StaffTexts } from "../../en/staff/index.ts";

export const entrance: StaffTexts["entrance"] = {
  installation: {
    administrator: "管理員",
    company: "公司",
    pagesIn: "後台語言",
    vat: "增值稅",
    noVat: "無",
    setUp: "完成設定",
    left: (time) => `連結剩餘 ${time}`,
    expired: "連結已過期",
    unknown: "連結無效",
    isDone: "wsctl 已完成設定",
    since: "過期時間",
    next: "新連結",
    hourly: "伺服器日誌，每小時更新",
    log: "Docker 日誌",
  },
  joining: {
    madeBy: "建立者",
    role: "角色",
    until: "有效至",
    withAuthenticator: "密碼和驗證器",
    accept: "接受",
  },
};
