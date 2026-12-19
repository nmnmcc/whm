import type { Count } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

export const domains: CustomerTexts["domains"] = {
  list: {
    domain: "域名",
    status: "状态",
    expires: "注册至",
    renewal: "续费",
    automatic: "自动",
    ends: "不续费",
    price: "价格",
    find: "查找域名",
    empty: "您还没有域名。",
  },
  years: (n: Count) => `${n.text} 年`,
  domain: {
    pending: "此域名尚未注册。订单付款并审核后，我们会立即办理。",
    pendingTransfer: "正在转入我们这里，可能需要几天。",
    grace: "此域名已过期，但仍可续费。请尽快支付账单以保留它。",
    expired: "此域名已过期。如需找回，请与我们联系。",
    toOrder: "查看订单",
    toInvoices: "查看未付账单",
    since: "开始日期",
    order: "订单",
    idProtection: "注册信息保护",
    idProtected: "您的信息不会公开。",
  },
  renewal: {
    title: "续费",
    isOn: (day: string, years: string, amount: string) =>
      `域名会自动续费：${years}的费用为 ${amount}，应于 ${day}支付。`,
    isOff: "域名不会续费。到期后，其他人可以注册它。",
    turnOn: "自动续费",
    turnOff: "不再续费",
    question: (name: string) => `要让 ${name} 到期吗？`,
    consequence: "到期后，使用该名称的网站和邮箱将停止工作，其他人也可以注册它。",
  },
  nameservers: {
    title: "域名服务器",
    names: "主机名，每行一个",
    hint: "至少两个。更改可能需要一天才能全面生效。",
  },
  moving: {
    title: "转移到其他服务商",
    locked: "域名已锁定，他人无法转走。转移前请先解锁。",
    unlocked: "域名未锁定。持有转移码的人可以将其转走。",
    lock: "锁定",
    unlock: "解锁",
    unlockQuestion: (name: string) => `要解锁 ${name} 吗？`,
    unlockConsequence: "解锁后，持有转移码的人可以转走域名。如果不转移，请重新锁定。",
    code: "转移码",
    codeHint: "新服务商会要求提供。请勿告诉其他人。",
    showCode: "显示转移码",
    mailed: (email: string) => `注册商会将转移码发送至 ${email}。`,
  },
  registrant: {
    title: "注册人",
    hint: "域名以这些信息注册。如需更改，请与我们联系。",
  },
  registry: {
    unknown: "注册商暂时没有响应，此处显示的是我们的记录。",
  },
};
