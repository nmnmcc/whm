import type { CustomerTexts } from "../../en/customer/index.ts";

export const renewals: CustomerTexts["renewals"] = {
  product: "产品",
  day: "日期",
  automatic: "自动续费",
  turnedOn: (name: string) => `${name}：自动续费已开启`,
  turnedOff: (name: string) => `${name}：自动续费已关闭`,
  domain: "域名",
  empty: "没有续费",
  nextCharge: "下次扣款",
  inAYear: "12 个月合计",
  monthly: (currency: string) => `每月，${currency}`,
  times: (count: string, price: string) => `${count} × ${price}`,
  total: "合计",
  form: {
    title: (name: string) => `续费 ${name}`,
    several: (count: string) => `续费 ${count} 项产品`,
    until: "付至",
    otherWay: "其他付款方式",
    tooEarly: "今天无法续费",
    invoiced: "账单未付",
    renewed: (name: string) => `已续费 ${name}`,
    invoice: "账单",
  },
};
