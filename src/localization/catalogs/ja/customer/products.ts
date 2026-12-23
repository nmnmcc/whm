import type { CustomerTexts } from "../../en/customer/index.ts";

export const products: CustomerTexts["products"] = {
  all: "すべて",
  parts: { website: "ウェブサイト", domain: "ドメイン", service: "サービス", ended: "終了" },
  kinds: { website: "ウェブサイト", domain: "ドメイン", service: "サービス" },
  name: "名前",
  kind: "種類",
  used: "使用量",
  automatic: "自動",
  on: "オン",
  off: "オフ",
  once: "1 回払い",
  search: "名前、ドメイン",
  renewals: { automatic: "自動", manual: "手動", soon: (days: string) => `${days} 日以内` },
  empty: "商品はありません",
  export: "エクスポート",
  renew: "更新",
  turnOn: "自動更新をオンにする",
  turnOff: "自動更新をオフにする",
  turnedOff: "支払い済みの期間が終わると、それぞれ終了します",
  domainSettings: "ドメインの設定",
  perYears: (price: string, years: string) => `${price} / ${years} 年`,
};
