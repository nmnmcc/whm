import type { CustomerTexts } from "../../en/customer/index.ts";

export const renewals: CustomerTexts["renewals"] = {
  product: "產品",
  day: "日期",
  automatic: "自動續費",
  turnedOn: (name: string) => `${name}：自動續費已開啟`,
  turnedOff: (name: string) => `${name}：自動續費已關閉`,
  domain: "網域",
  empty: "沒有續費",
  nextCharge: "下次扣款",
  inAYear: "12 個月合計",
  monthly: (currency: string) => `每月，${currency}`,
  times: (count: string, price: string) => `${count} × ${price}`,
  total: "合計",
  form: {
    title: (name: string) => `續費 ${name}`,
    several: (count: string) => `續費 ${count} 項產品`,
    until: "付至",
    otherWay: "其他付款方式",
    tooEarly: "今天無法續費",
    invoiced: "帳單未付",
    renewed: (name: string) => `已續費 ${name}`,
    invoice: "帳單",
  },
};
