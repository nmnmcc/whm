import type { Count } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  about: (company: string): string => `${company} 的產品與支援`,
  waiting: {
    title: "待處理",
    pay: (amount: string): string => `待付 ${amount}`,
    overdue: (day: string): string => `自 ${day}起逾期`,
    partOverdue: (amount: string, day: string): string => `其中 ${amount} 自 ${day}起逾期`,
    domains: (n: Count): string => `${n.text} 個網域即將到期`,
    until: (day: string): string => `註冊至 ${day}`,
    renew: "續費",
    tickets: (n: Count): string => `${n.text} 個工單已回覆`,
    read: "查看",
    quotes: (n: Count): string => `${n.text} 份報價單待接受`,
    consider: "查看",
    ended: "付款方式已過期",
    more: (n: Count): string => `另有 ${n.text} 項`,
  },
  due: (day: string): string => `應於 ${day}前付款`,
  wasDue: (day: string): string => `已於 ${day}到期`,
  allQuotes: "全部報價單",
  validUntil: (day: string): string => `有效期至 ${day}`,
  allServices: "全部服務",
  allTickets: "全部工單",
  offers: "產品",
  allOffers: "全部",
};
