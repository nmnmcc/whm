import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";

const service = "{{product}}{{#domain}}（{{domain}}）{{/domain}}";
const paidMeanwhile = "行き違いですでにお支払いいただいている場合は、ご容赦ください。";

export const mail: Messages["mail"] = {
  title: {
    Welcome: "ご登録のお礼",
    VerifyEmail: "メールアドレスの確認",
    ResetPassword: "パスワードの再設定",
    Invitation: "アカウントへの招待",
    EmailChanged: "メールアドレスの変更",
    OrderConfirmation: "ご注文の確認",
    InvoiceCreated: "新しい請求書",
    InvoiceReminder: "お支払い期限のお知らせ",
    InvoiceOverdue: "お支払い期限超過のお知らせ",
    InvoicePaid: "ご入金の確認",
    PaymentFailed: "自動決済の失敗",
    ServiceWelcome: "サービス開設のお知らせ",
    ServiceSuspended: "サービスの停止",
    ServiceUnsuspended: "サービスの再開",
    DomainRegistered: "ドメイン登録の完了",
    DomainTransferred: "ドメイン移管の完了",
    DomainRenewed: "ドメイン更新の完了",
    TicketOpened: "お問い合わせの受付",
    TicketReplied: "お問い合わせへの返信",
    QuoteDelivered: "見積書",
    CommissionPaid: "報酬の支払い",
    Custom: "スタッフからのメッセージ",
    StaffNewOrder: "スタッフ宛：新規注文",
    StaffTicket: "スタッフ宛：チケットへの投稿",
    StaffFailure: "スタッフ宛：処理の失敗",
  },
  draft: {
    Welcome: {
      subject: "{{company}} へようこそ",
      body: letter(
        "アカウントをご登録いただき、ありがとうございます。",
        "メールアドレス {{email}} で、こちらからログインできます。\n{{link}}",
      ),
    },
    VerifyEmail: {
      subject: "メールアドレスの確認をお願いします",
      body: letter(
        "24 時間以内に次のリンクを開いて、メールアドレスの確認を完了してください。\n{{link}}",
        "お心当たりがない場合は、このメールを無視してください。",
      ),
    },
    ResetPassword: {
      subject: "パスワードの再設定",
      body: letter(
        "{{company}} のアカウントについて、パスワード再設定の申請を受け付けました。ご本人による申請の場合は、1 時間以内にこちらで新しいパスワードを設定してください。\n{{link}}",
        "お心当たりがない場合は、このメールを無視してください。パスワードは変更されません。",
      ),
    },
    Invitation: {
      subject: "{{company}} のアカウントのご案内",
      body: letter(
        "{{company}} にお客様のアカウントが作成されました。ログインにはメールアドレス {{email}} をお使いください。",
        "7 日以内にこちらでパスワードを設定してください。\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "メールアドレスが変更されました",
      body: letter(
        "このメールアドレスをお使いだった {{company}} のアカウントのメールアドレスが、{{email}} に変更されました。今後、以前のアドレスにはお送りしません。",
        "お心当たりがない場合は、第三者がアカウントにアクセスしているおそれがあります。至急ご連絡ください。",
      ),
    },
    OrderConfirmation: {
      subject: "ご注文 {{order}} の確認",
      body: letter(
        "ご注文ありがとうございます。ご注文 {{order}} の内容は次のとおりです。",
        "{{items}}",
        "合計：{{total}}",
        given("link", "請求書はこちらでご確認いただけます。\n{{link}}"),
      ),
    },
    InvoiceCreated: {
      subject: "請求書 {{invoice}}",
      body: letter(
        "請求書 {{invoice}} をお送りします。",
        "{{items}}",
        "合計：{{total}}\nお支払い残額：{{balance}}\nお支払い期限：{{dueOn}}",
        "ご確認とお支払いはこちらからお願いします。\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "請求書 {{invoice}} のお支払い期限は {{dueOn}} です",
      body: letter(
        "請求書 {{invoice}} のお支払い期限は {{dueOn}} です。お支払い残額は {{balance}} です。",
        "お支払いはこちらからお願いします。\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "請求書 {{invoice}} のお支払い期限が過ぎています",
      body: letter(
        "請求書 {{invoice}} のお支払い期限（{{dueOn}}）が過ぎています。お支払い残額は {{balance}} です。",
        "サービスが停止されないよう、お早めにお支払いください。\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "請求書 {{invoice}} のご入金を確認しました",
      body: letter(
        "お支払いいただき、ありがとうございます。請求書 {{invoice}}（{{total}}）のお支払いが完了しました。",
        "請求書はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "請求書 {{invoice}} の決済に失敗しました",
      body: letter(
        "保存されているお支払い方法で、請求書 {{invoice}} の決済ができませんでした。",
        "お支払い残額：{{balance}}\nお支払い期限：{{dueOn}}",
        "お支払い方法をご確認いただくか、こちらからお支払いください。\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `サービスのご利用を開始できます：${service}`,
      body: letter(
        `${service} の準備が整いました。`,
        details(
          ["サーバー：", "server"],
          ["IP アドレス：", "ip"],
          ["ネームサーバー：", "nameservers"],
          ["ユーザー名：", "username"],
          ["パスワード：", "password"],
        ),
        "サービスの管理はこちらから行えます。\n{{link}}",
      ),
    },
    ServiceSuspended: {
      subject: `サービスを停止しました：${service}`,
      body: letter(`${service} を停止しました。`, "理由：{{reason}}", "詳細はこちらでご確認いただけます。\n{{link}}"),
    },
    ServiceUnsuspended: {
      subject: `サービスを再開しました：${service}`,
      body: letter(`${service} を再開しました。`, "サービスの管理はこちらから行えます。\n{{link}}"),
    },
    DomainRegistered: {
      subject: "ドメイン {{domain}} の登録が完了しました",
      body: letter(
        "ドメイン {{domain}} の登録が完了しました。{{#expiresOn}}有効期限は {{expiresOn}} です。{{/expiresOn}}",
        "ドメインの管理はこちらから行えます。\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "ドメイン {{domain}} の移管が完了しました",
      body: letter(
        "ドメイン {{domain}} の当社への移管が完了しました。{{#expiresOn}}有効期限は {{expiresOn}} です。{{/expiresOn}}",
        "ドメインの管理はこちらから行えます。\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "ドメイン {{domain}} を更新しました",
      body: letter(
        "ドメイン {{domain}} を更新しました。{{#expiresOn}}新しい有効期限は {{expiresOn}} です。{{/expiresOn}}",
        "ドメインの管理はこちらから行えます。\n{{link}}",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter(
        "お問い合わせ {{ticket}} を受け付けました。順次ご返信しますので、しばらくお待ちください。",
        given("link", "対応状況はこちらでご確認いただけます。\n{{link}}"),
      ),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter(
        "お問い合わせ {{ticket}} に返信がありました。",
        "{{message}}",
        given("link", "ご返信はこちらからお願いします。\n{{link}}"),
      ),
    },
    QuoteDelivered: {
      subject: "見積書 {{quote}}：{{subject}}",
      body: letter(
        "「{{subject}}」の見積書をご用意しました。",
        "{{items}}",
        "合計：{{total}}\n有効期限：{{validUntil}}",
        given("link", "ご確認とご承諾はこちらからお願いします。\n{{link}}"),
      ),
    },
    CommissionPaid: {
      subject: "アフィリエイト報酬：{{amount}}",
      body: letter(
        "アフィリエイト報酬 {{amount}} をアカウント残高に加算しました。ご紹介いただき、ありがとうございます。",
      ),
    },
    StaffNewOrder: {
      subject: "新規注文 {{order}}",
      body: paragraphs("{{customer}} 様からの注文 {{order}}", "{{items}}", "合計：{{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} 様がチケット {{ticket}} に投稿しました。", "{{message}}", "{{link}}"),
    },
    StaffFailure: {
      subject: "失敗：{{task}}{{#subject}}（{{subject}}）{{/subject}}",
      body: paragraphs(
        "次の処理に失敗しました：{{task}}{{#subject}}（{{subject}}）{{/subject}}",
        "理由：{{reason}}",
        "再実行または破棄はこちらから行えます。\n{{link}}",
      ),
    },
  },
  variable: {
    amount: "支払われた金額",
    balance: "請求書のお支払い残額",
    company: "貴社の名称",
    customer: "顧客またはゲストの名前",
    domain: "ドメイン名",
    dueOn: "請求書のお支払い期限",
    email: "ログインに使うメールアドレス",
    expiresOn: "ドメインの有効期限",
    greeting: "宛名（名前が分かる場合は名前入り）",
    invoice: "請求書番号",
    ip: "サービスの IP アドレス",
    items: "注文または請求の明細と金額（1 行に 1 件）",
    link: "メールの内容に対応するページのアドレス",
    message: "チケットに書かれた内容",
    name: "受信者の名前（分かる場合）",
    nameservers: "ドメインに設定するネームサーバー",
    order: "注文番号",
    password: "サービスのパスワード",
    product: "商品名",
    quote: "見積書番号",
    reason: "理由",
    server: "サーバー名",
    signature: "結びの言葉と貴社の名称",
    subject: "チケット、見積書、処理の件名",
    task: "行うはずだった処理",
    ticket: "チケット番号",
    total: "合計金額",
    username: "サービスのユーザー名",
    validUntil: "見積書を承諾できる最終日",
  },
  greeting: (name) => (name === null ? "お客様" : `${name} 様`),
  signature: (company) => `今後ともよろしくお願いいたします。\n${company}`,
  item: (description, amount) => `${description}：${amount}`,
  unsubscribe:
    "このメールは、お知らせとご案内の受け取りを希望された方にお送りしています。配信の停止はこちらから行えます。",
  sample: {
    customer: "佐藤 薫",
    message: "お問い合わせいただき、ありがとうございます。\n\n確認のうえ対応し、現在はすべて正常に動作しています。",
    name: "佐藤 薫",
    product: "ウェブホスティング M",
    reason: "お支払い期限を過ぎているため",
    subject: "ウェブサイトについての質問",
  },
};
