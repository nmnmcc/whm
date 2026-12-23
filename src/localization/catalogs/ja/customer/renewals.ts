import type { CustomerTexts } from "../../en/customer/index.ts";

export const renewals: CustomerTexts["renewals"] = {
  product: "商品",
  day: "日付",
  automatic: "自動更新",
  turnedOn: (name: string) => `${name}：自動更新をオンにしました`,
  turnedOff: (name: string) => `${name}：自動更新をオフにしました`,
  domain: "ドメイン",
  empty: "更新はありません",
  nextCharge: "次回の引き落とし",
  inAYear: "12 か月の合計",
  monthly: (currency: string) => `月別、${currency}`,
  times: (count: string, price: string) => `${count} × ${price}`,
  total: "合計",
  form: {
    title: (name: string) => `${name} の更新`,
    several: (count: string) => `${count} 件の商品を更新`,
    until: "お支払い済み期限",
    otherWay: "ほかの方法で支払う",
    tooEarly: "本日は更新できません",
    invoiced: "請求書が未払い",
    renewed: (name: string) => `${name} を更新しました`,
    invoice: "請求書",
  },
};
