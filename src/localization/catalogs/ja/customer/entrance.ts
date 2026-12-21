import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "ご注文とサービスの管理にはアカウントが必要です。",
    closed: "現在、こちらでは新しいアカウントを作成できません。",
    withOrder: "アカウントは最初のご注文の際に作成します。ストアで商品を選ぶと、ご注文の手続き中にこの画面に戻ります。",
    known: "アカウントをお持ちの方はこちらからログイン",
    currency: "通貨",
    currencyHint: "料金と請求書はこの通貨で表示されます。後から変更することはできません。",
    create: "アカウントを作成する",
    elsewhere: (provider: string) =>
      `${provider}でログインします。受け取った内容をご確認のうえ、残りの項目を入力してください。`,
    emailHint: "サービスに登録されているものと異なるアドレスを選んだ場合は、確認をお願いします。",
  },
  elsewhere: {
    or: "または、他のサービスのアカウントで:",
    with: (name: string) => `${name}で続ける`,
    working: "少々お待ちください…",
    cancelled: "サービスでのログインが完了しませんでした。",
    again: "ログインに戻る",
    unknown: "このサービスのアカウントと連携しているアカウントはまだありません。",
    register: "このアカウントで新規作成する",
    connectLater:
      "すでにアカウントをお持ちの場合は、パスワードでログインし、「ログインとセキュリティ」でサービスを連携してください。",
  },
  verify: {
    intro: "このアドレスがご本人のものであることを確認します。",
    confirm: "アドレスを確認する",
    done: "ありがとうございます。アドレスの確認が完了しました。",
  },
  invitation: {
    intro: (account: string, company: string) => `${company} の ${account} 様のアカウントに招待されています。`,
    asYou: (name: string, email: string) => `${name} 様（${email}）としてログインしています。`,
    accept: "招待を承諾する",
    isNew: "パスワードを設定すると、今後こちらからログインできます。",
    emailHint: "メールをお送りしたものと異なるアドレスを入力された場合は、確認が必要になります。",
    join: "パスワードを設定して進む",
    known: "以前にログインされたことのある方は、ログインして承諾してください",
  },
  unsubscribe: {
    intro: "お知らせやご案内の配信を停止します。請求書やサービスに関するご連絡は引き続きお送りします。",
    confirm: "配信を停止する",
    done: "配信を停止しました。今後、お知らせやご案内はお送りしません。",
  },
};
