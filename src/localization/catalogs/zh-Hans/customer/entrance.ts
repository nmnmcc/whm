import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "您需要账户才能订购和管理服务。",
    closed: "目前无法在此创建新账户。",
    known: "已有账户？请登录",
    currency: "货币",
    currencyHint: "您的价格和账单将使用此货币，之后无法更改。",
    create: "创建账户",
  },
  verify: {
    intro: "这将确认该地址属于您。",
    confirm: "确认我的地址",
    done: "谢谢，您的地址已确认。",
  },
  unsubscribe: {
    intro: "您将不再收到我们的新闻与优惠信息，但仍会收到账单和与您的服务有关的消息。",
    confirm: "停止接收新闻与优惠",
    done: "已完成，您将不再收到我们的新闻与优惠信息。",
  },
};
