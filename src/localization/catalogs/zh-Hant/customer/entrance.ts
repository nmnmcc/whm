import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "您需要帳戶才能訂購和管理服務。",
    closed: "目前無法在此建立新帳戶。",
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
  unsubscribe: {
    intro: "您將不再收到我們的最新消息與優惠，但仍會收到帳單和與您的服務有關的訊息。",
    confirm: "停止接收最新消息與優惠",
    done: "已完成，您將不再收到我們的最新消息與優惠。",
  },
};
