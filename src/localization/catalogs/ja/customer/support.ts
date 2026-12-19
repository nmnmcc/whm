import type { CustomerTexts } from "../../en/customer/index.ts";

export const support: CustomerTexts["support"] = {
  tickets: {
    subject: "件名",
    department: "部署",
    state: "状況",
    lastReply: "最終更新",
    empty: "お問い合わせはまだありません。",
  },
  question: {
    visitor: "アカウントをお持ちの方は、先にログインしてください。ご利用中のサービスを確認しながらお答えできます。",
    email: "メールアドレス",
    emailHint: "こちらに返信をお送りします。",
    department: "部署",
    service: "対象のサービス",
    noService: "特になし",
    subject: "件名",
    message: "お問い合わせ内容",
    priority: "優先度",
    send: "送信する",
    nobody: "現在、お問い合わせを受け付けていません。",
  },
  ticket: {
    sent: "ありがとうございます。メッセージを受け付けました。",
    number: "番号",
    guest: "このページへは、現在のURLからのみ戻れます。URLは、このお問い合わせに関するメールにも記載しています。",
    you: "お客様",
    reply: "返信する",
    live: "新しい回答は自動的に表示されます。",
    closed: "このお問い合わせは終了しています。返信すると再開されます。",
    solved: "解決しましたか？その場合は、お問い合わせを終了できます。新しいメッセージを送ると再開されます。",
    close: "お問い合わせを終了する",
    rate: "この回答はいかがでしたか？",
  },
};
