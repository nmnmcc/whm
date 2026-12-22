import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "公司",
    look: "外观",
    front: "首页",
    frame: "菜单与页脚",
    web: "搜索、统计与脚本",
    documents: "单据",
    maintenance: "维护",
    invoices: "账单",
    services: "订单与服务",
    domains: "域名",
    taxes: "税费",
    accounts: "账户",
    security: "登录与安全",
    retention: "数据保留",
    affiliates: "推广计划",
    support: "支持",
    content: "帮助、新闻与网络",
    mails: "邮件",
    automation: "自动化",
    projects: "项目",
    books: "账簿",
    einvoicing: "电子账单",
  },
  setting: {
    companyName: { label: "公司名称", help: "显示在账单、邮件和每个页面的顶部。" },
    companyEmail: { label: "公司电子邮箱", help: "接收客户的回复，以及没有其他人会收到的员工通知。" },
    companyAddress: {
      label: "公司地址",
      help: "按您输入的行显示在账单和每封邮件的末尾。位于同一国家或地区的地址不写出其名称。",
    },
    companyTaxId: { label: "税号", help: "显示在账单上。如果没有，请留空。" },
    language: { label: "默认语言", help: "用于访客的语言不受支持时、没有翻译的文字以及日志。" },
    footerLinks: { label: "页面底部的链接", help: "例如法律要求公示的经营者信息。" },
    timeZone: { label: "时区", help: "决定一天何时开始以及何时到期。" },
    termsUrl: { label: "服务条款", help: "客户下单时所同意的页面的地址。" },
    privacyUrl: {
      label: "隐私政策的网址",
      help: "显示在每个页面的底部，以及征求访客同意的地方。",
    },
    brandColor: {
      label: "颜色",
      help: "页面和邮件的其他颜色都由它推导而来，因此白天和夜间都清晰易读。",
    },
    brandPalette: {
      label: "色调",
      help: "如何由它生成其他颜色。",
    },
    brandCorners: {
      label: "边角",
      help: "按钮、卡片和输入框的边角。",
    },
    ownStyles: {
      label: "自定义样式表",
      help: "用于客户页面的 CSS，优先级最高。员工的页面不会使用它，因此即使出错也不会把任何人挡在外面。",
    },
    startHeadline: {
      label: "标题",
      help: "留空时，以贵公司的名义欢迎访客。",
    },
    startText: {
      label: "正文",
      help: "您最想先说的话。",
    },
    startParts: {
      label: "页面内容",
      help: "从上到下排列。",
    },
    startPanels: {
      label: "您的板块",
      help: "例如选择您的理由，每个板块都可以带一个链接。",
    },
    menu: {
      label: "菜单",
      help: "所有人在页面顶部看到的内容，按此顺序排列。",
    },
    socialAccounts: {
      label: "您的社交账号",
      help: "每个账号以图标形式显示在页面底部。",
    },
    pageHeader: {
      label: "每页上方的文字",
      help: "客户和访客都能看到，例如优惠通知。",
    },
    pageFooter: {
      label: "每页下方的文字",
      help: "位于页脚链接之上。",
    },
    indexed: {
      label: "允许搜索引擎收录页面",
      help: "仅限所有人都能阅读的页面。wsctl 会为搜索引擎生成站点地图。",
    },
    statistics: {
      label: "访问统计",
      help: "统计访问量的服务。wsctl 会生成其脚本，并告知每笔已付款的订单，但不透露下单人。",
    },
    statisticsAsks: {
      label: "先征得访客同意",
      help: "只统计同意的访客。除非在您的客户所在地使用该服务无需征得同意，否则请保持开启。",
    },
    ownScript: {
      label: "其他厂商的脚本",
      help: "例如在线聊天的脚本。它只在面向客户的页面上运行，绝不会在员工页面上运行。",
    },
    websites: {
      label: "您的网站",
      help: "例如 https://example.com，每行一个。这些网站的页面可以显示商店中的价格。",
    },
    maintenance: {
      label: "关闭客户页面",
      help: "已登录的员工仍可看到。API、邮件、任务和付款照常进行。",
    },
    maintenanceText: {
      label: "关闭期间显示的内容",
      help: "留空时，wsctl 会请访客稍后再来。",
    },
    maintenanceUrl: {
      label: "将所有人转到其他网址",
      help: "例如您的状态页网址。填写后不再显示上面的文字。",
    },
    documentPaper: {
      label: "纸张",
      help: "PDF 账单和报价单的纸张大小。",
    },
    documentLogoWidth: {
      label: "徽标宽度",
      help: "单位为毫米，10 到 120。高度会超过 30 的徽标会相应变窄。",
    },
    documentHeader: {
      label: "页首文字",
      help: "位于首页的徽标旁边。",
    },
    documentFooter: {
      label: "页脚文字",
      help: "每一页都有，最多八行。例如法律要求公司信函注明的内容。",
    },
    payTo: {
      label: "收款信息",
      help: "例如您的银行账户。显示在尚未付款的账单上。",
    },
    documentFileName: {
      label: "文件名",
      help: "必须包含 {{number}}，还可以使用 {{title}}、{{date}} 和 {{company}}。",
    },
    mailsCarryDocuments: {
      label: "邮件附上 PDF",
      help: "否则邮件只包含通往账单或报价单页面的链接。",
    },

    invoiceNumbers: { label: "账单编号", help: "{NUMBER} 代表连续递增的编号，{YEAR}、{MONTH} 和 {DAY} 代表账单日期。" },
    proformaNumbers: {
      label: "形式账单",
      help: "启用后，客户先收到带有独立编号的形式账单。付款后，它会成为正式账单，使用下一个账单编号和付款日期。",
    },
    creditNoteNumbers: {
      label: "贷项通知单编号",
      help: "贷项通知单用于冲减账单的全部或部分金额。已开具的账单本身永不更改。",
    },
    debitNoteNumbers: { label: "借项通知单编号", help: "借项通知单用于向账单增加金额，例如逾期费用。" },
    invoiceDaysBefore: { label: "为续费开具账单", help: "以便客户有时间付款。" },
    invoiceDaysFor: { label: "按周期提前出账", help: "留空则采用上面的天数。按年付款的客户往往希望有更多时间。" },
    onlyOneUnpaid: {
      label: "每次仅一张未付账单",
      help: "服务仍有未付账单时，不再为其开具新账单。漏开的周期随后每天补开一个。关闭后，每个周期都会按时开具账单。",
    },
    remindDaysBefore: { label: "在到期日前提醒", help: "用邮件提醒尚未支付的账单。" },
    billOnRegistrationDay: {
      label: "按注册日计费",
      help: "每位客户在其注册日对应的每月日期为服务付款。此设置优先于产品的计费日，不适用于域名和附加服务。",
    },
    renewAhead: {
      label: "允许提前续费",
      help: "客户可以在收到账单之前支付服务下一周期的费用。如果该服务还有未付账单或已申请取消，则不能提前续费。",
    },
    renewAheadDays: {
      label: "可提前续费的时间",
      help: "按计费周期分别设置。0 表示该周期的服务不能提前续费。产品可以有自己的限制。",
    },
    overdueNoticeDays: {
      label: "逾期通知",
      help: "在这些日子（例如 1、3、7）发送通知。不填则不发送。",
    },
    applyCredit: { label: "使用余额支付", help: "新账单优先从客户的余额中支付，直至余额用完。" },
    creditMinimum: { label: "单次充值最低金额", help: "客户单次充值的最低金额，以默认货币计。留空则不限制。" },
    creditMaximum: { label: "单次充值最高金额", help: "客户单次充值的最高金额，以默认货币计。留空则不限制。" },
    creditLimit: {
      label: "充值后的余额上限",
      help: "客户充值后的余额不能超过此金额。退款和多付款项计入余额，但不会被拒绝。留空则不限制。",
    },
    creditNeedsOrder: { label: "仅允许有生效订单的客户充值", help: "这样可防止陌生人用它试用盗来的银行卡。" },
    groupLines: {
      label: "合并相同的明细",
      help: "账单上显示“虚拟主机 × 5”，而不是五条明细。可以对个别客户或客户组关闭。",
    },
    jointPayments: {
      label: "允许客户合并支付账单",
      help: "客户可选择未付账单并一次付清总额。每张账单保持不变，并分得各自的款项。员工始终可以发起合并付款。",
    },
    chargeDaysBefore: { label: "从已保存的付款方式扣款", help: "填 0 则在到期日当天扣款。" },
    chargeAgain: {
      label: "被拒后再次扣款",
      help: "从第一次尝试起计算。支付平台会统计被拒的尝试，因此不会每天扣款。",
    },
    gatewayChoice: {
      label: "允许客户为发票选择其他支付平台",
      help: "服务或订单的发票通过为其选择的支付平台付款。关闭后，客户只能通过该平台付款，只有员工可以更改。",
    },
    payMethodsRemovable: {
      label: "允许客户删除已保存的付款方式",
      help: "否则只有员工可以删除，以便续费按约定扣款。客户始终可以添加其他付款方式，并选择用哪一个扣款。",
    },
    endingNoticeDay: {
      label: "通知本月卡片到期的客户",
      help: "在每月的这一天，为每张卡发送一封邮件。",
    },
    keepExpiredMethods: {
      label: "保留已过期的卡",
      help: "否则，卡会在其最后一个月的下个月被删除，包括此处和支付平台上的记录。",
    },
    lateFee: { label: "收取逾期费用", help: "对仍未支付的账单加收一次。" },
    cancelInvoicesAfter: {
      label: "取消未付账单",
      help: "仅限分文未付的账单。仍然存在的服务和域名的账单会保留。",
    },

    suspendAfter: { label: "暂停未付费的服务", help: "暂停的服务无法使用，但数据仍会保留。" },
    unsuspendWhenPaid: { label: "付款后恢复服务", help: "因逾期而暂停的服务在付款后立即恢复。" },
    terminateAfter: { label: "删除仍未付费的服务", help: "连同全部数据一起删除。必须晚于暂停的日子。" },
    cancelOrdersAfter: { label: "取消仍未付款的订单", help: "否则，它们会一直等到有人付款或取消。" },
    restAfter: {
      label: "将客户标记为未使用（天）",
      help: "没有运行中的服务、也没有未结事项的客户，在最后一次登录多少天后标记为未使用。下单后会恢复正常。留空则由员工决定。",
    },
    creditDowngrades: {
      label: "降级时退回余额",
      help: "客户更换为更便宜的方案时，已付费的剩余时间的差额会退回到其余额。",
    },
    customerActions: {
      label: "客户可对自己的机器执行的操作",
      help: "仅限机器的控制面板支持的操作。重装会删除机器上的所有内容。",
    },
    handWork: {
      label: "负责手动操作的部门",
      help: "对于没有控制面板的产品，当服务需要开通、暂停、恢复、删除或变更时，除非员工已亲自完成，wsctl 会在此部门创建工单。选择“无”则不通知任何人。",
    },
    accountNames: { label: "账户名的生成方式", help: "有自身长度限制的控制面板可能会截短账户名。" },
    panelPasswordLength: { label: "新密码长度", help: "用于控制面板上的账户。密码包含小写字母、大写字母和数字。" },
    panelPasswordSigns: { label: "新密码中包含符号", help: "例如 ! 或 %。部分控制面板和客户的软件可能无法正确处理。" },
    acceptPaidOrders: {
      label: "自动接受已付款的订单",
      help: "关闭后，每个订单都由员工接受；设为“接受订单时”开通的产品会等到那时。",
    },
    checkNewCustomers: {
      label: "审核新客户的订单",
      help: "没有运行中服务的客户，其订单即使已付款也要等员工接受，在此之前不会开通或注册任何内容。",
    },
    afterOrder: {
      label: "下单后显示",
      help: "客户下单后首先看到的页面。只有选择了支付平台时才会前往该平台，否则显示账单。",
    },
    mailFirstInvoice: {
      label: "通过邮件发送首张账单",
      help: "是否同时通过邮件发送订单的账单。关闭后，客户可在账单页面和订单确认邮件中找到它。",
    },
    firstInvoiceDays: {
      label: "订单付款期限",
      help: "下单后多少天账单到期。",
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
    askForConsent: {
      label: "注册时询问是否接收新闻与优惠",
      help: "显示一个选项框。只有本人勾选才构成同意。",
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

    projects: {
      label: "项目",
      help: "员工在项目中为客户安排工作，包括任务、工时、文件和消息。关闭后，任何人都看不到项目。",
    },
    projectRate: {
      label: "每小时费率",
      help: "工时计费时每小时工作的价格，除非员工另行输入费率。对于使用其他货币付款的客户，会自动换算。",
    },
    projectsShown: {
      label: "向客户显示其项目",
      help: "客户可以看到其项目的进展以及您选择的部分。员工之间的消息永远不会显示给客户。",
    },
    affiliates: { label: "推广计划", help: "他人通过客户的链接下单时，客户可获得佣金。" },
    commission: {
      label: "佣金",
      help: "每笔付款的百分比，或以默认货币计的固定金额。适用于今后加入的客户。",
    },
    commissionMaturesAfter: { label: "等待期", help: "付款有时会被退款，因此佣金在等待期之后才能提取。" },
    minimumPayout: { label: "最低提取金额", help: "佣金达到该金额后，客户才能提取。以默认货币计。" },

    closeTicketsAfter: {
      label: "关闭无回应的工单",
      help: "状态表示等待客户的工单，在客户没有回应时关闭，并邮件通知客户。",
    },
    ticketNumbers: {
      label: "工单编号",
      help: "{{code}} 是无法猜测的代码，{{number}} 依次递增。还可以加入 {{year}}、{{month}}、{{day}}、大写字母、数字和连字符，例如 HELP-{{year}}-{{number}}。现有工单的编号不变。",
    },
    keepPlaceInQueue: {
      label: "保留排队位置",
      help: "等待处理的工单按最早一条未回复的消息排序，客户再次留言不会排到末尾。否则按最后一条消息排序。",
    },
    latestMessageFirst: {
      label: "最新消息在前",
      help: "工单消息按从新到旧排列，员工和客户看到的顺序相同。否则按书写顺序排列。",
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
    attachmentMegabytes: { label: "文件大小上限", help: "适用于附加到工单的每个文件。" },

    networkReaders: {
      label: "谁可以查看网络状态",
      help: "无论如何设置，客户都会在账户中得知其服务所在服务器的问题。",
    },
    shareOn: {
      label: "新闻分享到",
      help: "每条新闻下方会显示这些网络的链接。只有读者点击后，对方才会得知。",
    },
    downloadMegabytes: {
      label: "下载文件的大小上限",
      help: "适用于员工提供给客户的文件。wsctl 前面的 Web 服务器也必须允许这么大的请求通过。",
    },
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
    ratesDaily: {
      label: "每天采用欧洲中央银行的汇率",
      help: "随每日任务一起进行。该行在工作日公布约 30 种货币的汇率。其他货币保留您输入的汇率。",
    },
    pricesFollowRates: {
      label: "让价格跟随汇率",
      help: "每次采用汇率时，其他货币的价格都会根据您默认货币的价格重新计算，包括产品、附加项、选项和域名。只存在于其他货币中的价格保持不变。",
    },
    domainNoticesBefore: {
      label: "到期前通知",
      help: "在域名到期前多少天通知客户和注册人，例如 30 和 7。对于通用域名，ICANN 要求在到期前约一个月和约一周各通知一次。",
    },
    domainNoticesAfter: {
      label: "到期后通知",
      help: "在域名到期后多少天通知，例如 3。对于通用域名，ICANN 要求在 5 天内通知一次。",
    },
    domainsDueBefore: {
      label: "域名续费的付款日",
      help: "设为 0 时，付款日就是域名过期当天。提前几天可留出余地，因为续费过晚可能费用更高，甚至失去域名。",
    },
    syncDomainsEvery: { label: "核对域名的间隔", help: "将每个域名与注册商处的信息核对。" },
    syncComingEvery: {
      label: "核对办理中域名的间隔",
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
    keepModuleLogs: {
      label: "保留模块日志",
      help: "对控制面板、注册商和支付平台的调用、失败的任务、wsctl 的错误、已发送的通知以及每日任务的记录。",
    },
    deleteActivitiesAfter: { label: "活动日志删除期限", help: "至少 30 天。此前客户和员工的操作将无法再查询。" },
    deleteMailsAfter: { label: "已发邮件删除期限", help: "至少 30 天。员工的日志和客户的账户中都不再显示。" },
    deleteAttachmentsAfter: { label: "附件删除期限", help: "至少 30 天，从已关闭工单的最后一条消息算起。消息会保留。" },
    deleteTicketsAfter: {
      label: "已关闭工单删除期限",
      help: "至少 30 天，从最后一条消息算起。消息、备注和附件会一并删除。",
    },
    eraseAccountsAfter: {
      label: "清除未使用和已关闭的账户",
      help: "从最后一张已付账单或最后一笔付款算起。从未付款的账户会立即清除。账单、贷项通知单和付款依法保留。",
    },
    eraseLoneUsers: {
      label: "一并清除没有其他账户的用户",
      help: "只登录此账户的用户会随账户一起清除。",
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
      help: "每行一个。留空时使用在售后缀中 wsctl 能查询是否可注册的前四个。",
    },
    keepIncomingMails: { label: "保留收到的邮件", help: "人们写给各部门的邮件。工单中的内容会一直保留。" },
    askForReleases: {
      label: "向 GitHub 查询新版本",
      help: "在 wsctl 启动时及每天一次。GitHub 只会知道查询来自何处，不会得知其他信息。关闭后，有更新的版本发布时，概览中不会提示。",
    },
    watchServers: {
      label: "每分钟检查服务器",
      help: "按每台服务器的设置，检查其是否响应以及状态地址报告的内容。关闭后，不会查询任何服务器。",
    },
    lookAtHostedDomains: {
      label: "每天检查托管的域名",
      help: "检查域名指向何处，以及网站提供的证书。关闭后不会进行任何查询，之前的结果保持不变。",
    },
    bookAccounts: {
      label: "账簿科目",
      help: "日记账和 DATEV 记录各类款项所用的科目。与您的会计科目表一样，所有科目位数相同。",
    },
    datev: {
      label: "DATEV",
      help: "您的税务顾问用来识别您的编号，以及您的会计年度开始的月份。",
    },
    invoiceFormat: {
      label: "客户收到的格式",
      help: "除非账户自行选择。每种格式都附带 PDF。",
    },
    companyRegistration: {
      label: "商业登记号",
      help: "如果贵公司没有增值税号，电子账单需要此号码。",
    },
    invoiceContact: {
      label: "账单联系人",
      help: "买方可以咨询的人员或部门。XRechnung 需要此项。",
    },
    invoicePhone: {
      label: "账单联系电话",
      help: "XRechnung 需要此项，以及贵公司的电子邮件地址。号码若没有 + 和国家/地区代码，则视为贵公司所在国家或地区的本地号码。",
    },
    bankAccount: {
      label: "银行账户",
      help: "客户转账汇入的 IBAN 或账号。",
    },
    bankCode: {
      label: "BIC",
      help: "贵公司开户银行的代码，如转账需要。",
    },
    untaxedCategory: {
      label: "无税明细",
      help: "电子账单如何称呼税务规则不征税的明细。",
    },
    untaxedReason: {
      label: "不征税的原因",
      help: "在电子账单中列于这些明细旁，例如免税所依据的法律。",
    },
    peppolId: {
      label: "Peppol 标识",
      help: "贵公司通过 Peppol 接收单据并发送单据所用的标识。",
    },
  },
  lookFile: {
    logo: {
      label: "徽标",
      help: "显示在每个页面顶部，代替公司名称。支持 SVG、PNG 或 JPEG。",
    },
    darkLogo: {
      label: "深色页面的徽标",
      help: "如未提供，则同样使用普通徽标。",
    },
    paperLogo: {
      label: "邮件和单据中的徽标",
      help: "请使用 PNG 或 JPEG，因为邮件程序不显示 SVG。如未提供，且页面徽标属于这类格式，则使用页面徽标。",
    },
    icon: {
      label: "图标",
      help: "显示在浏览器标签页中，以及将页面安装为应用时。请使用正方形的 SVG，或至少 192 像素的 PNG。如未提供，则显示公司名称的第一个字。",
    },
    typeface: {
      label: "字体",
      help: "用于所有页面的 WOFF2 文件，最好包含所有字重。其中缺少的文字使用其他字体显示。",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "银行转账",
  setting: {
    accessToken: "访问令牌",
    account: "账户",
    apiKey: "API 密钥",
    apiLoginId: "API 登录 ID",
    apiUser: "API 用户",
    bridge: "网桥",
    clientId: "客户端 ID",
    clientSecret: "客户端密钥",
    clientIp: "本服务器的 IP 地址",
    clone: "要克隆的虚拟机",
    cloudInit: "使用 cloud-init",
    allocations: "附加端口数",
    backups: "备份数",
    cpuPercent: "CPU（%）",
    databases: "数据库数",
    diskMegabytes: "磁盘（MB）",
    dockerImage: "Docker 镜像",
    eggId: "Egg ID",
    environment: "变量",
    io: "块 I/O 权重",
    startup: "启动命令",
    swapMegabytes: "交换空间（MB）",
    cores: "CPU 核心数",
    currency: "货币",
    customerId: "客户 ID",
    dedicatedIp: "独立 IP 地址",
    diskGigabytes: "磁盘（GB）",
    guest: "实例类型",
    instructions: "付款说明",
    ip: "IP 地址",
    image: "镜像",
    ips: "IPv4 地址数",
    keepDns: "保留 DNS 区域",
    keepMethods: "保存付款方式用于续费",
    location: "位置",
    locationId: "位置 ID",
    memoryMegabytes: "内存（MB）",
    node: "节点",
    nodeGroup: "节点组 ID",
    osId: "操作系统 ID",
    osTemplate: "操作系统模板",
    package: "套餐",
    plan: "服务方案",
    planId: "方案 ID",
    planName: "方案名称",
    projectId: "项目 ID",
    publishableKey: "可发布密钥",
    serverType: "服务器类型",
    reseller: "代理商账户",
    resellerAccounts: "代理商的账户数",
    resellerDiskGigabytes: "代理商的磁盘空间（GB）",
    resellerTrafficGigabytes: "代理商的流量（GB）",
    oversell: "超售",
    resellerId: "代理商 ID",
    sandbox: "测试环境",
    secret: "密钥",
    secretKey: "私密密钥",
    serverId: "服务器 ID",
    start: "创建后启动",
    storage: "存储",
    template: "容器模板",
    virtualization: "虚拟化类型",
    transactionKey: "交易密钥",
    webhookId: "Webhook ID",
    webhookSecret: "Webhook 签名密钥",
  },
  help: {
    "authorizenet.apiLoginId":
      "在 Merchant Interface 的 Account › Settings › API Credentials and Keys 中，与新的交易密钥一起获取。",
    "authorizenet.currency":
      "您在 Authorize.net 账户的唯一货币。其他货币的账单只有在此付款方式进行换算时才能用它支付。",
    "authorizenet.keepMethods": "保存的银行卡和银行账户存放在 Authorize.net 的客户档案中，续费随后会自动扣款。",
    "authorizenet.sandbox": "使用 apitest.authorize.net，需要单独的账户。",
    "banktransfer.instructions": "开户行、户名、账号或 IBAN，以及转账所需的其他信息。",
    "cpanel.dedicatedIp": "为每个账户分配服务器的一个空闲 IP 地址。",
    "cpanel.keepDns": "删除账户时，其域名仍保留在服务器的 DNS 中，例如邮件托管在别处时。",
    "cpanel.oversell": "代理商可以为其客户分配超出自身额度的磁盘空间和流量。仅在两者都设有上限时有效。",
    "cpanel.package": "WHM 中的套餐名称，如有代理商前缀也请写上，例如 reseller_basic。",
    "cpanel.reseller": "客户可以创建并管理自己的账户。",
    "einvoicebe.apiKey":
      "在 e-invoice.be 中该公司的 API settings 下。使用沙盒公司的密钥时，每份单据都通过电子邮件发送给该公司，而不经由 Peppol。",
    "directadmin.ip": "留空则使用服务器的 IP 地址。",
    "directadmin.reseller": "客户可以创建并管理自己的账户。此时套餐须为代理商套餐，IP 地址留空。",
    "enhance.plan": "您的组织在 Enhance 中的托管方案名称。订阅的所有限制均由该方案决定。",
    "gocardless.accessToken": "具有读写权限的 GoCardless 访问令牌。",
    "gocardless.sandbox": "使用 api-sandbox.gocardless.com，需要单独的账户。",
    "gocardless.webhookSecret": "在 GoCardless 使用上方的地址创建 Webhook 端点，然后复制其密钥。",
    "hestiacp.ip": "留空则由 HestiaCP 选择地址。",
    "hestiacp.package": "HestiaCP 中套餐的名称。账户的所有限制均由套餐决定。",
    "hetzner.image": "用于创建和重装机器的镜像，例如 ubuntu-24.04。",
    "hetzner.location": "创建机器的位置，例如 nbg1。",
    "hetzner.serverType": "例如 cpx22。机器的核心数、内存和磁盘由它决定。",
    "hmrc.clientId": "位于 HMRC Developer Hub 中您的应用，与密钥在一起。该应用需要“Check a UK VAT number”API 第 2 版。",
    "hmrc.sandbox": "使用 test-api.service.hmrc.gov.uk，其中只有虚构的税号。",
    "interworx.ip": "留空则使用服务器的 IP 地址。",
    "interworx.package": "NodeWorx 中 SiteWorx 套餐的名称。其限制会复制到账户中。",
    "mollie.apiKey": "在 Mollie 控制台的 Developers › API keys 中。以 test_ 开头的测试密钥只会进行试用付款。",
    "mollie.keepMethods":
      "客户的首次付款会在 Mollie 留下一份授权，之后的续费将自动从中扣款。此时 Mollie 只提供可以再次扣款的付款方式，并以一笔零金额的付款验证未付款而添加的银行卡。",
    "namecheap.account": "用于注册域名的账户。如果与 API 用户的账户相同，请留空。",
    "namecheap.apiKey": "位于 Namecheap 账户的 Profile > Tools > API Access。",
    "namecheap.clientIp": "本服务器的公网 IPv4 地址。请同时将其加入 API Access 中的白名单。",
    "namecheap.sandbox": "使用 sandbox.namecheap.com，需要单独的账户。",
    "namesilo.apiKey": "在 NameSilo 账户的 API Manager 中生成。请将密钥限制为仅供本服务器的 IP 地址使用。",
    "namesilo.sandbox": "使用 ote.namesilo.com，需要单独的 API 密钥。",
    "paypal.keepMethods": "客户授权的 PayPal 账户保存在 PayPal，续费随后会自动扣款。PayPal 须允许该应用保存付款方式。",
    "paypal.clientId": "位于 PayPal Developer Dashboard 的 Apps & Credentials，与密钥在一起。",
    "paypal.webhookId": "请在同一应用中用上方的地址和事件创建 Webhook，然后复制其 ID。",
    "plesk.ip": "留空则使用服务器的 IP 地址。",
    "plesk.reseller": "客户可以创建并管理自己的客户。此时服务方案须为代理商方案，IP 地址留空。",
    "proxmox.clone": "用于克隆新虚拟机的模板的 ID。",
    "proxmox.cloudInit": "仅当模板带有 cloud-init 驱动器时可用，用于设置用户名和密码。",
    "proxmox.template": "模板所在的卷，例如 local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst。",
    "pterodactyl.cpuPercent": "每个核心为 100。0 表示不限制。",
    "pterodactyl.diskMegabytes": "0 表示不限制。",
    "pterodactyl.environment": 'Egg 的变量，以 JSON 对象表示，例如 {"SERVER_JARFILE": "server.jar"}。',
    "pterodactyl.io": "介于 10 和 1000 之间。",
    "pterodactyl.locationId": "Pterodactyl 会在该位置选择一个节点及其上的空闲端口。",
    "pterodactyl.swapMegabytes": "-1 表示不限制，0 表示关闭交换空间。",
    "resellerclub.apiKey": "位于 ResellerClub 控制面板的 Settings > API。请在该处同时允许本服务器的 IP 地址。",
    "resellerclub.customerId": "ResellerClub 中的客户，所有域名都注册在其名下。",
    "resellerclub.resellerId": "显示在 ResellerClub 控制面板的个人资料中。",
    "resellerclub.sandbox": "使用 test.httpapi.com，需要演示账户。",
    "solusvm1.node": "创建机器所用节点的名称。如使用节点组，请留空。",
    "solusvm1.nodeGroup": "未指定节点时，SolusVM 会从该组中选择一个节点。",
    "solusvm1.osTemplate": "模板的文件名，不含扩展名，例如 centos-7-x86_64。机器由此创建和重装。",
    "solusvm1.planName": "SolusVM 中方案的名称。机器的资源取自该方案。",
    "solusvm2.osId": "用于创建和重装机器的操作系统镜像。",
    "solusvm2.projectId": "wsctl 所用令牌对应用户的项目。所有机器都在该项目中创建。",
    "stripe.keepMethods": "客户付款所用的银行卡和银行账户保存在 Stripe，之后的续费会自动扣款。",
    "stripe.publishableKey":
      "位于私密密钥旁边，以 pk_ 开头。填写后，客户在您页面上的 Stripe 表单中付款，可使用 Stripe 根据金额和所在国家提供的所有方式；不填写则在 Stripe 的页面上付款。",
    "stripe.secretKey": "位于 Stripe Dashboard 的 Developers > API keys，以 sk_ 或 rk_ 开头。",
    "stripe.webhookSecret":
      "请在 Stripe Dashboard 中用上方的地址和事件创建 Webhook 端点，然后复制以 whsec_ 开头的签名密钥。",
    "virtualizor.cores": "留空则使用方案中的值。",
    "virtualizor.memoryMegabytes": "留空则使用方案中的值。",
    "virtualizor.osId": "用于创建和重装机器的操作系统模板。",
    "virtualizor.planId": "Virtualizor 中的方案。产品未设置的各项均取自该方案。",
    "virtualizor.serverId": "新机器所在的服务器。主服务器为 0。",
    "virtualmin.plan":
      "Virtualmin 中账户方案（Account Plan）的名称。新服务器会获得该方案的功能和限制，更改时只应用其限制。",
  },
  guest: { lxc: "容器（LXC）", qemu: "虚拟机（QEMU）", openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
  limit: {
    disk: "磁盘空间（GB）",
    traffic: "每月流量（GB）",
    domains: "域名",
    subdomains: "子域名",
    parkedDomains: "停放域名",
    mailboxes: "邮箱",
    forwarders: "邮件转发",
    mailingLists: "邮件列表",
    autoresponders: "自动回复",
    databases: "数据库",
    ftpAccounts: "FTP 账户",
    anonymousFtp: "匿名 FTP（1 或 0）",
    cgi: "CGI 脚本（1 或 0）",
    php: "PHP（1 或 0）",
    shell: "Shell 访问（1 或 0）",
    cron: "计划任务（1 或 0）",
    ssl: "SSL（1 或 0）",
    spamFilter: "垃圾邮件过滤（1 或 0）",
    dnsControl: "DNS 记录（1 或 0）",
    systemInfo: "系统信息（1 或 0）",
  },
  addons: "附加套餐",
};
