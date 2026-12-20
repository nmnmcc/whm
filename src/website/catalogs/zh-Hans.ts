import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "跳到正文",
    manual: "文档（英文）",
    demo: "演示",
    source: "源代码",
    languages: "语言",
    license: "自由软件，以 AGPL 3.0 发布",
  },
  title: "wsctl：主机服务商的计费、开通与客服系统",
  description: "为主机服务商而写的自由软件：给客户出账单、开通服务器、续费域名、处理工单。打开浏览器就能完整试用。",
  opening: {
    title: "主机公司的夜班，交给 wsctl",
    about: "出账单、扣款、开通服务器、续费域名，顺便提醒忘了付款的人。早上醒来，账目分毫不差。",
    tryIt: "在浏览器里试用",
    read: "阅读文档",
    promise: "自由软件。没有授权码，不按客户数收费，也不会向任何人回传数据。",
  },
  night: {
    title: (day) => `${day}前的这一夜`,
    invoices: "为即将续费的服务生成账单",
    payments: "银行卡扣款，并寄出收据",
    reminders: "温和地提醒忘了付款的客户",
    suspended: "逾期一周，暂停服务",
    reactivated: "补上付款，立即恢复",
    domains: "在注册商处续费域名",
    orders: "开通新订单，并寄出密码",
    tickets: "把客户来信变成工单",
    byHand: "需要人工处理",
    note: "这是一个示例。您的数字会不一样，最后一行则是一样的。",
  },
  demo: {
    title: "不用约销售，直接打开",
    about:
      "演示不是视频，也不是别人的服务器，而是完整的 wsctl 连同它的 PostgreSQL 数据库，一起在您的浏览器里运行。您可以当客户，可以当员工，也可以翻看邮件。再按一下“30 天后”，几秒钟看完一个月的生意。",
    open: "打开演示",
    note: "无需注册。您在里面做的一切都留在自己的电脑上。",
  },
  parts: {
    title: "从下单到续费，全都在这里",
    billing: {
      name: "计费",
      about: "账单、报价单、余额、退款、逾期费用、按天折算，以及按国家和地区计税，货币数量不限。",
    },
    store: { name: "商店", about: "产品带可配置选项和附加服务，有优惠活动，有库存。客户自己就能升级、降级和取消。" },
    servers: {
      name: "服务器",
      about: "按您的规则，在 cPanel & WHM、DirectAdmin、Plesk 和 Proxmox VE 上创建、暂停、恢复和删除账户。",
    },
    domains: {
      name: "域名",
      about: "通过 Namecheap、NameSilo 和 ResellerClub 查询、注册、转移和续费，每个后缀单独定价。",
    },
    payments: { name: "支付", about: "Stripe、PayPal 和银行转账。账单到期当天，已保存的银行卡自动付款。" },
    support: { name: "客服", about: "网页和邮件工单、部门、预设回复、知识库，以及网络状态公告。" },
    staff: { name: "员工", about: "角色权限、两步验证、报表，还有一份谁做了什么的记录。" },
    api: { name: "API", about: "员工在页面上能做的，您的程序也能做：页面用的就是同一套 API。" },
  },
  books: {
    title: "错账，进不来",
    about: "多数软件在代码里检查金额，然后祈祷没有漏掉哪条路径。wsctl 把规则写进数据库本身，没有任何路径能绕过去。",
    refused: "以下这些，PostgreSQL 一概拒绝",
    sum: "总额与明细之和不符的账单",
    final: "对已付账单的修改",
    refund: "超过已付金额的退款",
    twice: "把同一笔付款记两次",
    balance: "与流水之和不符的余额",
    gap: "删除已开具的账单",
    end: "哪怕是有人凌晨三点手写 SQL，也一样。",
  },
  speed: {
    title: "快到让人怀疑是不是没刷新",
    about: (customers, invoices) =>
      `单个处理器核心每秒完成的页面数。数据库里有 ${customers} 个客户和 ${invoices} 张账单。`,
    first: "一张还没有人打开过的账单",
    again: "同一张账单，再次打开",
    day: "繁忙的一天：各种页面，同时账单不断变化",
    pages: ({ text }) => `每秒 ${text} 页`,
    how: "如何测量，以及它说明不了什么",
  },
  languages: {
    title: "七种语言，都是母语",
    about: "姓名、地址、日期、金额和单复数都跟随读者，无论在页面、邮件还是 PDF 里。没有哪个国家是“默认”的。",
    due: (sum, day) => `${sum}，${day}到期付款`,
  },
  freedom: {
    title: "永远属于您",
    about:
      "wsctl 是自由软件。您可以阅读它、修改它，给十个客户用，也可以给一百万个客户用。没有能把您关停的授权服务器，没有加密过的文件，也没有每年一月就涨价的价目表。",
  },
  start: {
    title: "今晚就开始",
    about: "一个程序，一个 PostgreSQL 数据库。不需要 Redis，也不需要 cron。",
    young: "wsctl 还很年轻：功能齐全，也经过测试，但还没有人在生产环境中运行它。您可以成为第一个。",
    install: "安装方法",
    source: "阅读源代码",
  },
  missing: { title: "这里什么也没有", about: "您要找的页面不存在，或者已经不在了。" },
};
