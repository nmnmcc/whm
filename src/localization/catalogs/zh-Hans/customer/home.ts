import type { Count } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  about: (company: string): string => `${company} 的产品与支持`,
  waiting: {
    title: "待处理",
    pay: (amount: string): string => `待付 ${amount}`,
    overdue: (day: string): string => `自 ${day}起逾期`,
    partOverdue: (amount: string, day: string): string => `其中 ${amount} 自 ${day}起逾期`,
    domains: (n: Count): string => `${n.text} 个域名即将到期`,
    until: (day: string): string => `注册至 ${day}`,
    renew: "续费",
    tickets: (n: Count): string => `${n.text} 个工单已回复`,
    read: "查看",
    quotes: (n: Count): string => `${n.text} 份报价单待接受`,
    consider: "查看",
    ended: "付款方式已过期",
    more: (n: Count): string => `另有 ${n.text} 项`,
  },
  due: (day: string): string => `应于 ${day}前支付`,
  wasDue: (day: string): string => `已于 ${day}到期`,
  allQuotes: "全部报价单",
  validUntil: (day: string): string => `有效期至 ${day}`,
  allServices: "全部服务",
  allTickets: "全部工单",
  offers: "产品",
  allOffers: "全部",
};
