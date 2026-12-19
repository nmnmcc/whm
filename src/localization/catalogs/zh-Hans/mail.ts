import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";

const service = "{{product}}{{#domain}}（{{domain}}）{{/domain}}";
const paidMeanwhile = "如果您已付款，请忽略此邮件。";

export const mail: Messages["mail"] = {
  title: {
    Welcome: "欢迎新客户",
    VerifyEmail: "验证电子邮箱",
    ResetPassword: "重置密码",
    Invitation: "账户邀请",
    EmailChanged: "电子邮箱已更改",
    OrderConfirmation: "订单确认",
    InvoiceCreated: "新账单",
    InvoiceReminder: "付款提醒",
    InvoiceOverdue: "账单逾期通知",
    InvoicePaid: "已收到付款",
    PaymentFailed: "自动扣款失败",
    ServiceWelcome: "服务已开通",
    ServiceSuspended: "服务已暂停",
    ServiceUnsuspended: "服务已恢复",
    DomainRegistered: "域名已注册",
    DomainTransferred: "域名已转入",
    DomainRenewed: "域名已续费",
    TicketOpened: "已收到请求",
    TicketReplied: "工单回复",
    QuoteDelivered: "报价单",
    CommissionPaid: "佣金已发放",
    Custom: "员工发送的消息",
    StaffNewOrder: "致员工：新订单",
    StaffTicket: "致员工：工单新消息",
    StaffFailure: "致员工：任务失败",
  },
  draft: {
    Welcome: {
      subject: "欢迎使用 {{company}}",
      body: letter("感谢您注册账户。", "您可以使用邮箱 {{email}} 在此登录：\n{{link}}"),
    },
    VerifyEmail: {
      subject: "请验证您的电子邮箱",
      body: letter(
        "请在 24 小时内打开以下链接，验证您的电子邮箱：\n{{link}}",
        "如果这不是您本人的操作，请忽略此邮件。",
      ),
    },
    ResetPassword: {
      subject: "重置您的密码",
      body: letter(
        "我们收到了重置您 {{company}} 账户密码的请求。如果是您本人的操作，请在 1 小时内在此设置新密码：\n{{link}}",
        "如果不是您本人的操作，请忽略此邮件，您的密码不会改变。",
      ),
    },
    Invitation: {
      subject: "您的 {{company}} 账户",
      body: letter(
        "我们已为您创建了 {{company}} 账户。请使用邮箱 {{email}} 登录。",
        "请在 7 天内在此设置密码：\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "您的电子邮箱已更改",
      body: letter(
        "原先使用此邮箱的 {{company}} 账户现已改用 {{email}}。今后我们不会再向旧邮箱发送邮件。",
        "如果这不是您本人的操作，可能有他人进入了该账户，请立即与我们联系。",
      ),
    },
    OrderConfirmation: {
      subject: "您的订单 {{order}}",
      body: letter(
        "感谢您的订购。订单 {{order}} 的内容如下：",
        "{{items}}",
        "合计：{{total}}",
        given("link", "您可以在此查看账单：\n{{link}}"),
      ),
    },
    InvoiceCreated: {
      subject: "账单 {{invoice}}",
      body: letter(
        "您的账单 {{invoice}} 内容如下：",
        "{{items}}",
        "合计：{{total}}\n待付金额：{{balance}}\n付款期限：{{dueOn}}",
        "您可以在此查看并支付账单：\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "提醒：账单 {{invoice}} 将于 {{dueOn}} 到期",
      body: letter(
        "账单 {{invoice}} 将于 {{dueOn}} 到期，待付金额为 {{balance}}。",
        "您可以在此付款：\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "账单 {{invoice}} 已逾期",
      body: letter(
        "账单 {{invoice}} 已于 {{dueOn}} 到期，待付金额为 {{balance}}。",
        "请尽快付款，以免服务中断：\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "已收到账单 {{invoice}} 的付款",
      body: letter("感谢您的付款。账单 {{invoice}}（{{total}}）已付清。", "您可以在此查看账单：\n{{link}}"),
    },
    PaymentFailed: {
      subject: "账单 {{invoice}} 扣款失败",
      body: letter(
        "我们未能使用您保存的付款方式支付账单 {{invoice}}。",
        "待付金额：{{balance}}\n付款期限：{{dueOn}}",
        "请检查该付款方式，或在此支付账单：\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `您的服务已开通：${service}`,
      body: letter(
        `您的服务 ${service} 已开通。`,
        details(
          ["服务器：", "server"],
          ["IP 地址：", "ip"],
          ["域名服务器：", "nameservers"],
          ["用户名：", "username"],
          ["密码：", "password"],
        ),
        "您可以在此管理服务：\n{{link}}",
      ),
    },
    ServiceSuspended: {
      subject: `服务已暂停：${service}`,
      body: letter(`您的服务 ${service} 已暂停。`, "原因：{{reason}}", "您可以在此查看详情：\n{{link}}"),
    },
    ServiceUnsuspended: {
      subject: `服务已恢复：${service}`,
      body: letter(`您的服务 ${service} 已恢复。`, "您可以在此管理服务：\n{{link}}"),
    },
    DomainRegistered: {
      subject: "域名 {{domain}} 已注册",
      body: letter(
        "域名 {{domain}} 已为您注册{{#expiresOn}}，有效期至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理域名：\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "域名 {{domain}} 已转入",
      body: letter(
        "域名 {{domain}} 已转入我们这里{{#expiresOn}}，有效期至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理域名：\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "域名 {{domain}} 已续费",
      body: letter(
        "域名 {{domain}} 已续费{{#expiresOn}}，有效期延至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理域名：\n{{link}}",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter("我们已收到您的请求 {{ticket}}，会尽快答复。", given("link", "您可以在此查看进展：\n{{link}}")),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter("您的请求 {{ticket}} 有新回复：", "{{message}}", given("link", "您可以在此回复：\n{{link}}")),
    },
    QuoteDelivered: {
      subject: "报价单 {{quote}}：{{subject}}",
      body: letter(
        "我们为您准备了一份报价单：{{subject}}",
        "{{items}}",
        "合计：{{total}}\n有效期至：{{validUntil}}",
        given("link", "您可以在此查看并接受报价单：\n{{link}}"),
      ),
    },
    CommissionPaid: {
      subject: "您的佣金：{{amount}}",
      body: letter("我们已将推广佣金 {{amount}} 计入您的账户余额。感谢您的推荐。"),
    },
    StaffNewOrder: {
      subject: "新订单 {{order}}",
      body: paragraphs("{{customer}} 提交了订单 {{order}}：", "{{items}}", "合计：{{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} 在工单 {{ticket}} 中写道：", "{{message}}", "{{link}}"),
    },
    StaffFailure: {
      subject: "失败：{{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "以下任务失败：{{task}}{{#subject}} – {{subject}}{{/subject}}",
        "原因：{{reason}}",
        "您可以在此重试或放弃该任务：\n{{link}}",
      ),
    },
  },
  variable: {
    amount: "已发放的金额",
    balance: "账单的待付金额",
    company: "贵公司的名称",
    customer: "客户或访客的姓名",
    domain: "域名",
    dueOn: "账单的付款期限",
    email: "用于登录的电子邮箱",
    expiresOn: "域名的有效期",
    greeting: "称呼，已知姓名时包含姓名",
    invoice: "账单编号",
    ip: "服务的 IP 地址",
    items: "订购或计费的项目及金额，每行一项",
    link: "邮件所涉页面的网址",
    message: "工单中的消息内容",
    name: "收件人的姓名（如已知）",
    nameservers: "域名应使用的域名服务器",
    order: "订单编号",
    password: "服务的密码",
    product: "产品名称",
    quote: "报价单编号",
    reason: "原因",
    server: "服务器名称",
    signature: "结束语及贵公司的名称",
    subject: "工单、报价单或任务的主题",
    task: "需要执行的任务",
    ticket: "工单编号",
    total: "总金额",
    username: "服务的用户名",
    validUntil: "可接受报价单的最后日期",
  },
  greeting: (name) => (name === null ? "您好！" : `${name}，您好！`),
  signature: (company) => `此致\n${company}`,
  item: (description, amount) => `${description}：${amount}`,
  unsubscribe: "您收到此邮件，是因为您选择了接收新闻和优惠信息。您可以在此退订：",
  sample: {
    customer: "陈晓",
    message: "感谢您的来信。\n\n我们已检查并处理，现在一切恢复正常。",
    name: "陈晓",
    product: "网站托管 M",
    reason: "逾期未付款",
    subject: "关于我的网站的问题",
  },
};
