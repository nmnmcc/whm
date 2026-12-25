import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  history: "记录",
  areas: {
    products: "产品",
    billing: "账单",
    support: "支持",
    account: "账户",
  },
  terms: "服务条款",
  switchAccount: "切换账户",
  privacy: "隐私政策",
  accept: <A>(terms: A, privacy: A | null): ReadonlyArray<A | string> =>
    privacy === null ? ["接受", terms] : ["接受", terms, "和", privacy],
  others: {
    title: "第三方服务",
    text: (names: string) => `${names}：Cookie 与访问的页面`,
    allow: "允许",
    decline: "拒绝",
    choose: "隐私选项",
  },
  closed: {
    title: "维护中",
    toOthers: "对客户关闭，仅员工可见",
  },
  issues: {
    since: (moment: string): string => `自 ${moment} 起`,
    planned: (moment: string): string => `计划自 ${moment} 起`,
    close: (issue: string): string => `关闭通知：${issue}`,
  },
  unverified: "电子邮箱未验证",
  sendAgain: "重新发送链接",
  sent: "链接已发送",
  stopActing: "返回客户页面",
  acting: (staff: string, customer: string) => `${staff} 代 ${customer} 操作`,
};
