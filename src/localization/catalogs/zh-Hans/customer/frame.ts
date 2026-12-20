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
  unverified: "请通过我们发送给您的链接确认您的电子邮箱。",
  sendAgain: "重新发送链接",
  sent: "链接已发送。",
  stopActing: "返回客户页面",
  acting: (staff: string, customer: string) =>
    `${staff} 正在代表 ${customer} 操作。此处的所有操作都会记录为由员工完成。`,
};
