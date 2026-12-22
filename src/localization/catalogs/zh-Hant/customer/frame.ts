import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  areas: {
    services: "服務",
    domains: "網域",
    billing: "帳務",
    support: "支援",
    account: "帳戶",
  },
  terms: "服務條款",
  switchAccount: "切換帳戶",
  privacy: "隱私權政策",
  others: {
    title: "其他廠商的服務",
    text: (company: string, names: string) =>
      `${company} 希望在這些頁面上使用 ${names}。這些服務可能會儲存 Cookie，並得知您造訪了哪些頁面。`,
    allow: "允許",
    decline: "拒絕",
    choose: "隱私選項",
  },
  closed: {
    title: "我們很快回來",
    text: "頁面正在維護，暫時關閉。請您稍後再來。",
    toOthers: "目前只有員工能看到此頁面。客戶頁面已關閉。",
  },
  issues: {
    since: (moment: string): string => `自 ${moment} 起`,
    planned: (moment: string): string => `計畫自 ${moment} 起`,
    close: (issue: string): string => `關閉通知：${issue}`,
  },
  unverified: "請透過我們寄給您的連結確認您的電子郵件地址。",
  sendAgain: "重新傳送連結",
  sent: "連結已寄出。",
  stopActing: "返回客戶頁面",
  acting: (staff: string, customer: string) =>
    `${staff} 正在代表 ${customer} 操作。此處的所有操作都會記錄為由員工完成。`,
};
