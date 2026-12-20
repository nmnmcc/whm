import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "您需要帳戶才能訂購和管理服務。",
    closed: "目前無法在此建立新帳戶。",
    withOrder: "帳戶將在首次下單時建立。請先在商店中選擇商品，下單時會回到此頁面。",
    known: "已有帳戶？請登入",
    currency: "貨幣",
    currencyHint: "您的價格和帳單將使用此貨幣，之後無法變更。",
    create: "建立帳戶",
  },
  verify: {
    intro: "這將確認此地址屬於您。",
    confirm: "確認我的地址",
    done: "謝謝，您的地址已確認。",
  },
  invitation: {
    intro: (account: string, company: string) => `您受邀加入 ${account} 在 ${company} 的帳戶。`,
    asYou: (name: string, email: string) => `您目前以 ${name}（${email}）的身分登入。`,
    accept: "接受邀請",
    isNew: "請設定密碼，此後您即可在此登入。",
    emailHint: "如果使用的地址與我們寄送邀請的地址不同，您需要先確認該地址。",
    join: "設定密碼並繼續",
    known: "以前登入過？請登入後接受邀請",
  },
  unsubscribe: {
    intro: "您將不再收到我們的最新消息與優惠，但仍會收到帳單和與您的服務有關的訊息。",
    confirm: "停止接收最新消息與優惠",
    done: "已完成，您將不再收到我們的最新消息與優惠。",
  },
};
