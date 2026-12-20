import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "公司",
    invoices: "账单",
    services: "订单与服务",
    domains: "域名",
    taxes: "税费",
    accounts: "账户",
    affiliates: "推广计划",
    support: "支持",
    mails: "邮件",
    automation: "自动化",
  },
  setting: {
    companyName: { label: "公司名称", help: "显示在账单、邮件和每个页面的顶部。" },
    companyEmail: { label: "公司电子邮箱", help: "接收客户的回复，以及没有其他人会收到的员工通知。" },
    companyAddress: { label: "公司地址", help: "按您输入的行显示在账单和每封邮件的末尾。" },
    companyTaxId: { label: "税号", help: "显示在账单上。如果没有，请留空。" },
    companyCountry: { label: "国家或地区", help: "位于该处的地址不写出国家或地区名称。" },
    language: { label: "默认语言", help: "用于访客的语言不受支持时、没有翻译的文字以及日志。" },
    footerLinks: { label: "页面底部的链接", help: "例如法律要求公示的经营者信息。" },
    timeZone: { label: "时区", help: "决定一天何时开始以及何时到期。" },
    termsUrl: { label: "服务条款", help: "客户下单时所同意的页面的地址。" },

    invoicePrefix: { label: "账单编号前缀", help: "其后是连续的编号。" },
    invoiceDaysBefore: { label: "提前出账（天）", help: "在到期日前多少天为续费开具账单。" },
    remindDaysBefore: { label: "付款提醒（天）", help: "在到期日前多少天提醒客户支付未付账单。留空则不提醒。" },
    overdueNoticeDays: {
      label: "逾期通知（天）",
      help: "在到期日后的第几天发送通知，例如 1、3、7。系统会在这些日子再次从已保存的付款方式扣款。",
    },
    applyCredit: { label: "使用余额支付", help: "新账单优先从客户的余额中支付，直至余额用完。" },
    chargeDaysBefore: {
      label: "提前扣款（天）",
      help: "在到期日前多少天从已保存的付款方式扣款。填 0 则在到期日当天扣款。",
    },
    lateFee: { label: "逾期费用", help: "对逾期账单仅收取一次：按总额的百分比，或以默认货币计的固定金额。" },

    suspendAfter: { label: "暂停服务（天）", help: "在到期日后多少天暂停未付费的服务。留空则不自动暂停。" },
    unsuspendWhenPaid: { label: "付款后恢复服务", help: "因逾期而暂停的服务在付款后立即恢复。" },
    terminateAfter: {
      label: "删除服务（天）",
      help: "在到期日后多少天删除已暂停的服务及其全部数据。天数必须大于暂停服务的天数。留空则不自动删除。",
    },
    cancelOrdersAfter: {
      label: "取消未付款订单（天）",
      help: "在账单到期日后多少天取消未付款的订单。留空则保留未付款的订单。",
    },
    creditDowngrades: {
      label: "降级时退回余额",
      help: "客户更换为更便宜的方案时，已付费的剩余时间的差额会退回到其余额。",
    },
    acceptPaidOrders: {
      label: "自动接受已付款的订单",
      help: "关闭后，每个订单都由员工接受；设为“接受订单时”开通的产品会等到那时。",
    },
    cancellation: {
      label: "客户可以取消服务",
      help: "客户可以自行申请终止服务，可选择立即终止或在已付费的周期结束时终止。",
    },

    taxes: { label: "收取税费", help: "按照税务规则计算。" },
    taxInclusive: { label: "价格含税", help: "不缴税的客户按扣除贵国税费后的价格付款。关闭后，税费会另外加到价格上。" },
    taxCompound: { label: "第二种税按含第一种税的金额计算", help: "计算第二种税时，金额中包含第一种税。" },
    taxPerLine: { label: "按明细逐行舍入税额", help: "每种税先按明细逐行舍入，再相加。关闭后，每张账单只舍入一次。" },
    taxDomains: { label: "对域名征税", help: "对域名的注册、转入和续费征税。" },
    taxLateFees: { label: "对逾期费用征税", help: "是否需要征税取决于适用于您的法律。" },
    taxWrittenLines: {
      label: "对手动填写的明细征税",
      help: "您在账单或报价单上填写的明细是否默认计税。每条明细都可以单独更改。",
    },

    registration: { label: "开放注册", help: "关闭后，只有员工可以创建客户账户。" },
    verifyEmail: { label: "要求验证邮箱", help: "客户打开发送到其邮箱的链接后才能下单。" },

    affiliates: { label: "推广计划", help: "他人通过客户的链接下单时，客户可获得佣金。" },
    commission: {
      label: "佣金",
      help: "每笔付款的百分比，或以默认货币计的固定金额。适用于今后加入的客户。",
    },
    commissionMaturesAfter: { label: "等待期（天）", help: "佣金在多少天后可以提取。在此期间，付款仍可能被退款。" },
    minimumPayout: { label: "最低提取金额", help: "佣金达到该金额后，客户才能提取。以默认货币计。" },

    closeTicketsAfter: {
      label: "关闭已回复的工单（小时）",
      help: "您回复后，客户多少小时未回应则关闭工单。留空则不自动关闭。",
    },
    reopenByMail: {
      label: "收到邮件时重新打开已关闭的工单",
      help: "关闭此项后，邮件会被拒收，并提示发件人另写一封新邮件。",
    },
    copiesByMail: {
      label: "向邮件抄送栏中的人发送副本",
      help: "此后他们会收到该工单的所有回复，并可在其中发言。仅当您的邮件服务器会核实发件人时才应启用。",
    },
    attachmentTypes: { label: "允许的文件类型", help: "可以附加到工单的文件扩展名，例如 .pdf。" },
    attachmentMegabytes: { label: "文件大小上限（MB）", help: "适用于附加到工单的每个文件。" },

    sendMails: { label: "发送邮件", help: "关闭后，wsctl 只把邮件写入日志而不发送，例如在您迁移客户期间。" },
    copyOfAll: {
      label: "所有邮件的副本",
      help: "每封邮件也会发送到此邮箱，收件人看不到。密码以及可进入账户的链接不会包含在内。",
    },
    staffSender: {
      label: "发给员工的邮件的发件人名称",
      help: "留空则使用贵公司的名称。",
    },
    mailHeader: {
      label: "每封邮件的开头",
      help: "显示在发给客户的每封邮件正文上方。网址会变成链接。",
    },
    mailSignature: {
      label: "签名",
      help: "在所有邮件中替换 {{signature}}。留空则使用带有贵公司名称的简短结束语。",
    },
    mailFooter: {
      label: "每封邮件的结尾",
      help: "显示在发给客户的每封邮件末尾，位于贵公司名称和地址之后，例如法律要求在商务信函中注明的信息。",
    },
    dailyHour: {
      label: "每日任务的时间（时）",
      help: "续费、提醒、暂停等任务每天执行一次，从您所在时区的这个钟点开始。",
    },
    domainNoticesBefore: {
      label: "到期前通知（天）",
      help: "在域名到期前多少天通知客户和注册人，例如 30 和 7。对于通用域名，ICANN 要求在到期前约一个月和约一周各通知一次。",
    },
    domainNoticesAfter: {
      label: "到期后通知（天）",
      help: "在域名到期后多少天通知，例如 3。对于通用域名，ICANN 要求在 5 天内通知一次。",
    },
    domainsDueBefore: {
      label: "域名续费的到期付款日（过期前天数）",
      help: "设为 0 时，付款日就是域名过期当天。提前几天可留出余地，因为续费过晚可能费用更高，甚至失去域名。",
    },
    syncDomainsEvery: { label: "核对域名（小时）", help: "每隔多少小时向注册商查询一次域名信息。" },
    syncComingEvery: {
      label: "核对办理中的域名（小时）",
      help: "适用于需要时间的注册和转入。域名到位后，客户会立即收到通知。",
    },
    followRegistrars: {
      label: "采用注册商的信息",
      help: "如果注册商记录的过期日期、状态或域名服务器不同，此处的记录会随之更新。否则差异会列出，由员工逐一决定。",
    },
    internationalNames: {
      label: "销售其他文字的名称",
      help: "例如 bücher.example 或 例え.example。仅限域名后缀的注册商支持注册的情况；由于部分注册局需要，客户须注明名称的语言。",
    },
    nameservers: {
      label: "默认域名服务器",
      help: "客户未填写时用于新域名。如果留空，则使用注册商的域名服务器。",
    },
    domainContact: {
      label: "所有域名的联系人",
      help: "在注册局负责所有域名的管理、技术和付款事宜的人。如果留空，则由各域名的注册人负责。",
    },
    lateRenewals: {
      label: "过期域名仍可续费",
      help: "在其后缀规定的期限内可续费，并收取该后缀设定的费用。否则域名在到期次日即视为失效。",
    },
    customersRelease: {
      label: "允许客户自行移交域名",
      help: "将英国的域名移交到其他注册商的标签。关闭后只有员工可以操作。",
    },
    customersRemove: {
      label: "允许客户自行删除域名",
      help: "在注册商支持的情况下，由注册局在域名到期前将其删除。关闭后只有员工可以操作。",
    },
    premiumDomains: {
      label: "出售溢价域名",
      help: "注册局对部分域名收取更高的费用。开启后，商店会显示注册商的报价加上您的加价，客户可逐年订购和续费；关闭后，会请客户与您联系。",
    },
    spotlight: {
      label: "优先显示的后缀",
      help: "每行一个，最多八个。无论查询什么名称，它们都会连同价格显示在结果最前面。",
    },
    suggestions: {
      label: "推荐域名的数量",
      help: "客户查询域名时，另外显示多少个可注册的域名。填 0 则不推荐。",
    },
    suggestedExtensions: {
      label: "用于推荐的后缀",
      help: "每行一个。留空时使用在售的前四个后缀。",
    },
    keepModuleLogs: { label: "保留模块日志（天）", help: "对控制面板、注册商和支付平台的调用记录保留多久。" },
    keepIncomingMails: {
      label: "保留收到的邮件（天）",
      help: "发给各部门的邮件在日志中保留多久。工单中的内容不受影响。",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "银行转账",
  setting: {
    account: "账户",
    apiKey: "API 密钥",
    apiUser: "API 用户",
    bridge: "网桥",
    clientId: "客户端 ID",
    clientSecret: "客户端密钥",
    clientIp: "本服务器的 IP 地址",
    clone: "要克隆的虚拟机",
    cloudInit: "使用 cloud-init",
    cores: "CPU 核心数",
    customerId: "客户 ID",
    dedicatedIp: "独立 IP 地址",
    diskGigabytes: "磁盘（GB）",
    guest: "实例类型",
    instructions: "付款说明",
    ip: "IP 地址",
    memoryMegabytes: "内存（MB）",
    node: "节点",
    package: "套餐",
    plan: "服务方案",
    reseller: "代理商账户",
    resellerId: "代理商 ID",
    sandbox: "测试环境",
    saveCards: "保存银行卡用于续费",
    secret: "密钥",
    secretKey: "私密密钥",
    start: "创建后启动",
    storage: "存储",
    template: "容器模板",
    webhookId: "Webhook ID",
    webhookSecret: "Webhook 签名密钥",
  },
  help: {
    "banktransfer.instructions": "开户行、户名、账号或 IBAN，以及转账所需的其他信息。",
    "cpanel.dedicatedIp": "为每个账户分配服务器的一个空闲 IP 地址。",
    "cpanel.package": "WHM 中的套餐名称，如有代理商前缀也请写上，例如 reseller_basic。",
    "cpanel.reseller": "客户可以创建并管理自己的账户。",
    "directadmin.ip": "留空则使用服务器的 IP 地址。",
    "hmrc.clientId": "位于 HMRC Developer Hub 中您的应用，与密钥在一起。该应用需要“Check a UK VAT number”API 第 2 版。",
    "hmrc.sandbox": "使用 test-api.service.hmrc.gov.uk，其中只有虚构的税号。",
    "namecheap.account": "用于注册域名的账户。如果与 API 用户的账户相同，请留空。",
    "namecheap.apiKey": "位于 Namecheap 账户的 Profile > Tools > API Access。",
    "namecheap.clientIp": "本服务器的公网 IPv4 地址。请同时将其加入 API Access 中的白名单。",
    "namecheap.sandbox": "使用 sandbox.namecheap.com，需要单独的账户。",
    "namesilo.apiKey": "在 NameSilo 账户的 API Manager 中生成。请将密钥限制为仅供本服务器的 IP 地址使用。",
    "namesilo.sandbox": "使用 ote.namesilo.com，需要单独的 API 密钥。",
    "paypal.clientId": "位于 PayPal Developer Dashboard 的 Apps & Credentials，与密钥在一起。",
    "paypal.webhookId": "请在同一应用中用上方的地址和事件创建 Webhook，然后复制其 ID。",
    "plesk.ip": "留空则使用服务器的 IP 地址。",
    "proxmox.clone": "用于克隆新虚拟机的模板的 ID。",
    "proxmox.cloudInit": "仅当模板带有 cloud-init 驱动器时可用，用于设置用户名和密码。",
    "proxmox.template": "模板所在的卷，例如 local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst。",
    "resellerclub.apiKey": "位于 ResellerClub 控制面板的 Settings > API。请在该处同时允许本服务器的 IP 地址。",
    "resellerclub.customerId": "ResellerClub 中的客户，所有域名都注册在其名下。",
    "resellerclub.resellerId": "显示在 ResellerClub 控制面板的个人资料中。",
    "resellerclub.sandbox": "使用 test.httpapi.com，需要演示账户。",
    "stripe.saveCards": "客户付款时可以保存银行卡，之后的续费会自动扣款。",
    "stripe.secretKey": "位于 Stripe Dashboard 的 Developers > API keys，以 sk_ 或 rk_ 开头。",
    "stripe.webhookSecret":
      "请在 Stripe Dashboard 中用上方的地址和事件创建 Webhook 端点，然后复制以 whsec_ 开头的签名密钥。",
  },
  guest: { lxc: "容器（LXC）", qemu: "虚拟机（QEMU）" },
};
