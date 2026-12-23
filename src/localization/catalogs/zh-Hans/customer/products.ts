import type { CustomerTexts } from "../../en/customer/index.ts";

export const products: CustomerTexts["products"] = {
  all: "全部",
  parts: { website: "网站", domain: "域名", service: "服务", ended: "已终止" },
  kinds: { website: "网站", domain: "域名", service: "服务" },
  name: "名称",
  kind: "类型",
  used: "用量",
  automatic: "自动",
  on: "开",
  off: "关",
  once: "一次性",
  search: "名称、域名",
  renewals: { automatic: "自动", manual: "手动", soon: (days: string) => `${days} 天内` },
  empty: "没有产品",
  export: "导出",
  renew: "续费",
  turnOn: "开启自动续费",
  turnOff: "关闭自动续费",
  turnedOff: "各项在已付期限结束时终止",
  domainSettings: "域名设置",
  perYears: (price: string, years: string) => `${price} / ${years} 年`,
};
