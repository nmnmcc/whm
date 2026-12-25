import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  history: "記錄",
  areas: {
    products: "產品",
    billing: "帳單",
    support: "支援",
    account: "帳戶",
  },
  terms: "服務條款",
  switchAccount: "切換帳戶",
  privacy: "隱私權政策",
  accept: <A>(terms: A, privacy: A | null): ReadonlyArray<A | string> =>
    privacy === null ? ["接受", terms] : ["接受", terms, "和", privacy],
  others: {
    title: "第三方服務",
    text: (names: string) => `${names}：Cookie 與造訪的頁面`,
    allow: "允許",
    decline: "拒絕",
    choose: "隱私選項",
  },
  closed: {
    title: "維護中",
    toOthers: "對客戶關閉，僅員工可見",
  },
  issues: {
    since: (moment: string): string => `自 ${moment} 起`,
    planned: (moment: string): string => `計畫自 ${moment} 起`,
    close: (issue: string): string => `關閉通知：${issue}`,
  },
  unverified: "電子郵件地址未驗證",
  sendAgain: "重新傳送連結",
  sent: "連結已傳送",
  /** What stands above every page while staff see the account as its customer does. */
  errand: {
    title: "員工存取",
    readOnly: "唯讀",
    mayChange: "可編輯",
    left: (time: string) => `剩餘 ${time}`,
    allow: "允許編輯",
    end: "結束",
  },
};
