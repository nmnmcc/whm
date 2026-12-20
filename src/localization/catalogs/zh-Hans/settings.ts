import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "公司",
    invoices: "账单",
    services: "订单与服务",
    taxes: "税费",
    accounts: "账户",
    security: "登录与安全",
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
    restAfter: {
      label: "将客户标记为未使用（天）",
      help: "没有运行中的服务、也没有未结事项的客户，在最后一次登录多少天后标记为未使用。下单后会恢复正常。留空则由员工决定。",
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
    panelLinks: {
      label: "服务控制面板中的链接",
      help: "cPanel 会按此顺序在每个账户中显示它们，并链接到此处的这些页面。如果允许让客户登录的链接，它们会以账户所有者的身份登录。",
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

    registration: {
      label: "谁可以创建账户",
      help: "员工随时可以为客户创建账户。",
    },
    verifyEmail: { label: "要求验证邮箱", help: "客户打开发送到其邮箱的链接后才能下单。" },
    requiredFields: {
      label: "客户必须填写的项目",
      help: "姓名和电子邮箱始终必填。税费根据地址计算。",
    },
    lockedFields: {
      label: "客户不能自行更改的项目",
      help: "尚未填写的项目仍可由客户填写，之后只有员工可以更改。",
    },
    consentBox: {
      label: "注册时是否询问接收新闻与优惠",
      help: "在欧盟等地区，预先勾选不构成同意。",
    },
    consentText: {
      label: "勾选框旁的文字",
      help: "请说明发送的内容和频率。留空则使用 wsctl 的文字。客户记录中会保留当时显示的文字。",
    },
    chooseMails: {
      label: "客户自行选择接收哪些邮件",
      help: "账户所有者决定是否接收有关账单、服务等的邮件。有关域名的邮件必须有人接收。有关密码和登录的邮件始终发送。",
    },
    staffSecondStep: {
      label: "要求员工使用两步验证",
      help: "尚未设置的人（包括您自己）在设置之前无法进行其他操作。API 密钥不受影响。",
    },
    customerSecondStep: {
      label: "要求客户使用两步验证",
      help: "所有在客户页面登录的用户都必须先完成设置，才能进入账户。",
    },
    passwordLength: {
      label: "密码的最少字符数",
      help: "12 至 64 个字符。适用于今后设置的密码。",
    },
    passwordHistory: {
      label: "不得重复使用的旧密码数量",
      help: "始终包括当前密码，以及在它之前的这么多个。wsctl 只保存其哈希值。",
    },
    askForLeaks: {
      label: "向 Have I Been Pwned 查询泄露的密码",
      help: "它收录的数量远多于 wsctl 自带的列表。它只会收到哈希值的前五个字符（许多密码都相同），绝不会收到密码。如果没有响应，wsctl 将只使用自带的列表。",
    },
    entryLinks: {
      label: "让客户直接登录的链接",
      help: "您自己的程序（例如门户）可以通过 API 获取让客户免密码登录的链接。客户可以拒绝。",
    },
    phonePin: {
      label: "电话 PIN 码",
      help: "客户在账户中看到 PIN 码，来电时报出。员工在该人员的页面输入后，只会得知是否正确。",
    },
    staffReset: {
      label: "员工可以申请重置密码的链接",
      help: "关闭后，仅能读取邮箱的人无法借此登录。同事仍可发送链接，也可以通过命令行生成。",
    },
    blockStaffAfter: {
      label: "员工登录失败多少次后暂停",
      help: "同一网络在一次暂停的时长内失败达到该次数，即暂停登录。留空则不暂停。",
    },
    blockStaffFor: { label: "暂停时长（分钟）", help: "在此期间，任何人都无法从该网络登录员工后台。" },
    trustedNetworks: {
      label: "永不屏蔽的网络",
      help: "每行一个，例如您办公室的网络。无论屏蔽列表如何设置，它们始终可以访问。",
    },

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
    syncDomainsEvery: { label: "核对域名（小时）", help: "每隔多少小时与注册商核对一次域名信息。" },
    nameservers: {
      label: "默认域名服务器",
      help: "客户未填写时用于新域名。如果留空，则使用注册商的域名服务器。",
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
