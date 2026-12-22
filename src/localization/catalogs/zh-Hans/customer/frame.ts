import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  areas: {
    services: "服务",
    domains: "域名",
    billing: "账务",
    support: "支持",
    account: "账户",
  },
  terms: "服务条款",
  switchAccount: "切换账户",
  privacy: "隐私政策",
  others: {
    title: "其他厂商的服务",
    text: (company: string, names: string) =>
      `${company} 希望在这些页面上使用 ${names}。这些服务可能会存储 Cookie，并了解您访问了哪些页面。`,
    allow: "允许",
    decline: "拒绝",
    choose: "隐私选项",
  },
  closed: {
    title: "我们很快回来",
    text: "页面正在维护，暂时关闭。请您稍后再来。",
    toOthers: "目前只有员工能看到此页面。客户页面已关闭。",
  },
  issues: {
    since: (moment: string): string => `自 ${moment} 起`,
    planned: (moment: string): string => `计划自 ${moment} 起`,
    close: (issue: string): string => `关闭通知：${issue}`,
  },
  unverified: "请通过我们发送给您的链接确认您的电子邮箱。",
  sendAgain: "重新发送链接",
  sent: "链接已发送。",
  stopActing: "返回客户页面",
  acting: (staff: string, customer: string) =>
    `${staff} 正在代表 ${customer} 操作。此处的所有操作都会记录为由员工完成。`,
};
