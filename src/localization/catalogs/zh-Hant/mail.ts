import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";

const service = "{{product}}{{#domain}}（{{domain}}）{{/domain}}";
const paidMeanwhile = "如果您已付款，請忽略此郵件。";

export const mail: Messages["mail"] = {
  title: {
    Welcome: "歡迎新客戶",
    VerifyEmail: "驗證電子郵件地址",
    ResetPassword: "重設密碼",
    Invitation: "帳戶邀請",
    EmailChanged: "電子郵件地址已變更",
    OrderConfirmation: "訂單確認",
    InvoiceCreated: "新帳單",
    InvoiceReminder: "付款提醒",
    InvoiceOverdue: "帳單逾期通知",
    InvoicePaid: "已收到付款",
    PaymentFailed: "自動扣款失敗",
    ServiceWelcome: "服務已開通",
    ServiceSuspended: "服務已暫停",
    ServiceUnsuspended: "服務已恢復",
    DomainRegistered: "網域名稱已註冊",
    DomainTransferred: "網域名稱已轉入",
    DomainRenewed: "網域名稱已續約",
    TicketOpened: "已收到請求",
    TicketReplied: "工單回覆",
    QuoteDelivered: "報價單",
    CommissionPaid: "佣金已發放",
    Custom: "員工傳送的訊息",
    StaffNewOrder: "致員工：新訂單",
    StaffTicket: "致員工：工單新訊息",
    StaffFailure: "致員工：工作失敗",
  },
  draft: {
    Welcome: {
      subject: "歡迎使用 {{company}}",
      body: letter("感謝您註冊帳戶。", "您可以使用電子郵件地址 {{email}} 在此登入：\n{{link}}"),
    },
    VerifyEmail: {
      subject: "請驗證您的電子郵件地址",
      body: letter(
        "請在 24 小時內開啟以下連結，驗證您的電子郵件地址：\n{{link}}",
        "如果這不是您本人的操作，請忽略此郵件。",
      ),
    },
    ResetPassword: {
      subject: "重設您的密碼",
      body: letter(
        "我們收到了重設您 {{company}} 帳戶密碼的請求。如果是您本人的操作，請在 1 小時內在此設定新密碼：\n{{link}}",
        "如果不是您本人的操作，請忽略此郵件，您的密碼不會改變。",
      ),
    },
    Invitation: {
      subject: "您的 {{company}} 帳戶",
      body: letter(
        "我們已為您建立 {{company}} 帳戶。請使用電子郵件地址 {{email}} 登入。",
        "請在 7 天內在此設定密碼：\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "您的電子郵件地址已變更",
      body: letter(
        "原先使用此地址的 {{company}} 帳戶現已改用 {{email}}。今後我們不會再寄送郵件至舊地址。",
        "如果這不是您本人的操作，可能有他人進入了該帳戶，請立即與我們聯絡。",
      ),
    },
    OrderConfirmation: {
      subject: "您的訂單 {{order}}",
      body: letter(
        "感謝您的訂購。訂單 {{order}} 的內容如下：",
        "{{items}}",
        "合計：{{total}}",
        given("link", "您可以在此查看帳單：\n{{link}}"),
      ),
    },
    InvoiceCreated: {
      subject: "帳單 {{invoice}}",
      body: letter(
        "您的帳單 {{invoice}} 內容如下：",
        "{{items}}",
        "合計：{{total}}\n待付金額：{{balance}}\n付款期限：{{dueOn}}",
        "您可以在此查看並支付帳單：\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "提醒：帳單 {{invoice}} 將於 {{dueOn}} 到期",
      body: letter(
        "帳單 {{invoice}} 將於 {{dueOn}} 到期，待付金額為 {{balance}}。",
        "您可以在此付款：\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "帳單 {{invoice}} 已逾期",
      body: letter(
        "帳單 {{invoice}} 已於 {{dueOn}} 到期，待付金額為 {{balance}}。",
        "請儘快付款，以免服務中斷：\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "已收到帳單 {{invoice}} 的付款",
      body: letter("感謝您的付款。帳單 {{invoice}}（{{total}}）已付清。", "您可以在此查看帳單：\n{{link}}"),
    },
    PaymentFailed: {
      subject: "帳單 {{invoice}} 扣款失敗",
      body: letter(
        "我們無法使用您儲存的付款方式支付帳單 {{invoice}}。",
        "待付金額：{{balance}}\n付款期限：{{dueOn}}",
        "請檢查該付款方式，或在此支付帳單：\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `您的服務已開通：${service}`,
      body: letter(
        `您的服務 ${service} 已開通。`,
        details(
          ["伺服器：", "server"],
          ["IP 位址：", "ip"],
          ["名稱伺服器：", "nameservers"],
          ["使用者名稱：", "username"],
          ["密碼：", "password"],
        ),
        "您可以在此管理服務：\n{{link}}",
      ),
    },
    ServiceSuspended: {
      subject: `服務已暫停：${service}`,
      body: letter(`您的服務 ${service} 已暫停。`, "原因：{{reason}}", "您可以在此查看詳情：\n{{link}}"),
    },
    ServiceUnsuspended: {
      subject: `服務已恢復：${service}`,
      body: letter(`您的服務 ${service} 已恢復。`, "您可以在此管理服務：\n{{link}}"),
    },
    DomainRegistered: {
      subject: "網域名稱 {{domain}} 已註冊",
      body: letter(
        "網域名稱 {{domain}} 已為您註冊{{#expiresOn}}，有效期限至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理網域名稱：\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "網域名稱 {{domain}} 已轉入",
      body: letter(
        "網域名稱 {{domain}} 已轉入我們這裡{{#expiresOn}}，有效期限至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理網域名稱：\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "網域名稱 {{domain}} 已續約",
      body: letter(
        "網域名稱 {{domain}} 已續約{{#expiresOn}}，有效期限延至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理網域名稱：\n{{link}}",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter("我們已收到您的請求 {{ticket}}，會儘快答覆。", given("link", "您可以在此查看進度：\n{{link}}")),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter("您的請求 {{ticket}} 有新回覆：", "{{message}}", given("link", "您可以在此回覆：\n{{link}}")),
    },
    QuoteDelivered: {
      subject: "報價單 {{quote}}：{{subject}}",
      body: letter(
        "我們為您準備了一份報價單：{{subject}}",
        "{{items}}",
        "合計：{{total}}\n有效期限至：{{validUntil}}",
        given("link", "您可以在此查看並接受報價單：\n{{link}}"),
      ),
    },
    CommissionPaid: {
      subject: "您的佣金：{{amount}}",
      body: letter("我們已將推廣佣金 {{amount}} 計入您的帳戶餘額。感謝您的推薦。"),
    },
    StaffNewOrder: {
      subject: "新訂單 {{order}}",
      body: paragraphs("{{customer}} 送出了訂單 {{order}}：", "{{items}}", "合計：{{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} 在工單 {{ticket}} 中寫道：", "{{message}}", "{{link}}"),
    },
    StaffFailure: {
      subject: "失敗：{{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "以下工作失敗：{{task}}{{#subject}} – {{subject}}{{/subject}}",
        "原因：{{reason}}",
        "您可以在此重試或放棄該工作：\n{{link}}",
      ),
    },
  },
  variable: {
    amount: "已發放的金額",
    balance: "帳單的待付金額",
    company: "貴公司的名稱",
    customer: "客戶或訪客的姓名",
    domain: "網域名稱",
    dueOn: "帳單的付款期限",
    email: "用於登入的電子郵件地址",
    expiresOn: "網域名稱的有效期限",
    greeting: "稱呼，已知姓名時包含姓名",
    invoice: "帳單編號",
    ip: "服務的 IP 位址",
    items: "訂購或計費的項目及金額，每行一項",
    link: "郵件所涉頁面的網址",
    message: "工單中的訊息內容",
    name: "收件人的姓名（如已知）",
    nameservers: "網域名稱應使用的名稱伺服器",
    order: "訂單編號",
    password: "服務的密碼",
    product: "產品名稱",
    quote: "報價單編號",
    reason: "原因",
    server: "伺服器名稱",
    signature: "結束語及貴公司的名稱",
    subject: "工單、報價單或工作的主題",
    task: "需要執行的工作",
    ticket: "工單編號",
    total: "總金額",
    username: "服務的使用者名稱",
    validUntil: "可接受報價單的最後日期",
  },
  greeting: (name) => (name === null ? "您好！" : `${name}，您好！`),
  signature: (company) => `此致\n${company}`,
  item: (description, amount) => `${description}：${amount}`,
  unsubscribe: "您收到此郵件，是因為您選擇了接收最新消息和優惠資訊。您可以在此取消訂閱：",
  sample: {
    customer: "陳曉",
    message: "感謝您的來信。\n\n我們已檢查並處理，現在一切恢復正常。",
    name: "陳曉",
    product: "網站代管 M",
    reason: "逾期未付款",
    subject: "關於我的網站的問題",
  },
};
