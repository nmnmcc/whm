import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    closed: "暫停新增帳戶",
    withOrder: "僅可在下單時新增帳戶",
    known: "使用既有帳戶登入",
    currency: "貨幣",
    currencyHint: "之後無法變更",
    create: "建立帳戶",
    elsewhere: (provider: string) => `使用 ${provider} 登入`,
    emailHint: "其他地址需驗證",
  },
  elsewhere: {
    or: "或使用",
    with: (name: string) => `使用 ${name}`,
    working: "正在登入…",
    cancelled: "登入已取消",
    again: "登入",
    unknown: "未連結任何帳戶",
    register: "建立帳戶",
    connectLater: "既有帳戶可在「登入與安全」中連結",
  },
  verify: {
    confirm: "驗證",
    done: "電子郵件已驗證",
  },
  invitation: {
    intro: (account: string, company: string) => `${account} 在 ${company} 的帳戶`,
    asYou: (name: string, email: string) => `已登入：${name}，${email}`,
    accept: "接受",
    emailHint: "其他地址需驗證",
    join: "接受",
    known: "登入並接受",
  },
  servicePassword: {
    once: (time: string) => `僅可查看一次，有效期至 ${time}`,
    show: "查看密碼",
  },
  unsubscribe: {
    intro: "帳單與服務通知照常傳送",
    confirm: "取消訂閱",
    done: "已取消訂閱",
  },
};
