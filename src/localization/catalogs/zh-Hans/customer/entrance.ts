import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "您需要账户才能订购和管理服务。",
    closed: "目前无法在此创建新账户。",
    withOrder: "账户将在首次下单时创建。请先在商店中选择商品，下单时会回到此页面。",
    known: "已有账户？请登录",
    currency: "货币",
    currencyHint: "您的价格和账单将使用此货币，之后无法更改。",
    create: "创建账户",
    elsewhere: (provider: string) => `您将通过 ${provider} 登录。请核对我们收到的信息，并填写其余内容。`,
    emailHint: "如果您选择的地址与该服务已知的不同，我们会请您确认。",
  },
  elsewhere: {
    or: "或使用您在其他服务的账户：",
    with: (name: string) => `使用 ${name}`,
    working: "请稍候……",
    cancelled: "您未在该服务完成登录。",
    again: "返回登录",
    unknown: "此处尚无账户与该服务的这个账户关联。",
    register: "用它创建新账户",
    connectLater: "已有账户？请用密码登录，然后在“登录与安全”中关联该服务。",
  },
  verify: {
    intro: "这将确认该地址属于您。",
    confirm: "确认我的地址",
    done: "谢谢，您的地址已确认。",
  },
  invitation: {
    intro: (account: string, company: string) => `您受邀加入 ${account} 在 ${company} 的账户。`,
    asYou: (name: string, email: string) => `您当前以 ${name}（${email}）的身份登录。`,
    accept: "接受邀请",
    isNew: "请设置密码，此后您即可在此登录。",
    emailHint: "如果使用的地址与我们发送邀请的地址不同，您需要先确认该地址。",
    join: "设置密码并继续",
    known: "以前登录过？请登录后接受邀请",
  },
  unsubscribe: {
    intro: "您将不再收到我们的新闻与优惠信息，但仍会收到账单和与您的服务有关的消息。",
    confirm: "停止接收新闻与优惠",
    done: "已完成，您将不再收到我们的新闻与优惠信息。",
  },
};
