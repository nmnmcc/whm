import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    closed: "暂停新建账户",
    withOrder: "仅可在下单时新建账户",
    known: "使用已有账户登录",
    currency: "货币",
    currencyHint: "之后不可更改",
    create: "创建账户",
    elsewhere: (provider: string) => `使用 ${provider} 登录`,
    emailHint: "其他地址需验证",
  },
  elsewhere: {
    or: "或使用",
    with: (name: string) => `使用 ${name}`,
    working: "正在登录…",
    cancelled: "登录已取消",
    again: "登录",
    unknown: "未关联任何账户",
    register: "创建账户",
    connectLater: "已有账户可在“登录与安全”中关联",
  },
  verify: {
    confirm: "验证",
    done: "邮箱已验证",
  },
  invitation: {
    intro: (account: string, company: string) => `${account} 在 ${company} 的账户`,
    asYou: (name: string, email: string) => `已登录：${name}，${email}`,
    accept: "接受",
    emailHint: "其他地址需验证",
    join: "接受",
    known: "登录并接受",
  },
  servicePassword: {
    once: (time: string) => `仅可查看一次，有效期至 ${time}`,
    show: "查看密码",
  },
  unsubscribe: {
    intro: "账单与服务通知照常发送",
    confirm: "退订",
    done: "已退订",
  },
};
