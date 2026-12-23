import type { CustomerTexts } from "../../en/customer/index.ts";

export const products: CustomerTexts["products"] = {
  all: "全部",
  parts: { website: "網站", domain: "網域", service: "服務", ended: "已終止" },
  kinds: { website: "網站", domain: "網域", service: "服務" },
  name: "名稱",
  kind: "類型",
  used: "用量",
  automatic: "自動",
  on: "開",
  off: "關",
  once: "一次性",
  search: "名稱、網域",
  renewals: { automatic: "自動", manual: "手動", soon: (days: string) => `${days} 天內` },
  empty: "沒有產品",
  export: "匯出",
  renew: "續費",
  turnOn: "開啟自動續費",
  turnOff: "關閉自動續費",
  turnedOff: "各項在已付期限結束時終止",
  domainSettings: "網域設定",
  perYears: (price: string, years: string) => `${price} / ${years} 年`,
};
