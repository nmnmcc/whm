import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "ご注文とサービスの管理にはアカウントが必要です。",
    closed: "現在、こちらでは新しいアカウントを作成できません。",
    known: "アカウントをお持ちの方はこちらからログイン",
    currency: "通貨",
    currencyHint: "料金と請求書はこの通貨で表示されます。後から変更することはできません。",
    create: "アカウントを作成する",
  },
  verify: {
    intro: "このアドレスがご本人のものであることを確認します。",
    confirm: "アドレスを確認する",
    done: "ありがとうございます。アドレスの確認が完了しました。",
  },
  unsubscribe: {
    intro: "お知らせやご案内の配信を停止します。請求書やサービスに関するご連絡は引き続きお送りします。",
    confirm: "配信を停止する",
    done: "配信を停止しました。今後、お知らせやご案内はお送りしません。",
  },
};
