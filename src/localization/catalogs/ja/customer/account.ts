import type { CustomerTexts } from "../../en/customer/index.ts";

export const account: CustomerTexts["account"] = {
  profile: {
    name: "お名前",
    nameHint: "普段お使いの表記でフルネームをご入力ください。",
    company: "会社名",
    phone: "電話番号",
    phoneHint: "「+」と国番号から始めてご入力ください。",
    taxId: "税務登録番号",
    taxIdHint:
      "事業者として消費税や付加価値税などを納める際の番号があれば、ご入力ください。VAT 番号は、DE や GB などの国コードから始まります。",
    taxIdState: {
      awaited:
        "この番号を税務当局に照会しています。確認されるまでは、番号をお持ちでない場合と同じく税金を請求いたします。",
      confirmed: "この番号は税務当局により確認されました。",
      unknown:
        "この番号は税務当局に登録がありません。番号をご確認ください。確認されるまでは、番号をお持ちでない場合と同じく税金を請求いたします。",
    },
    language: "言語",
    languageHint: "このサイトと、お送りするメールの言語です。",
    timeZone: "タイムゾーン",
    timeZoneNone: "ブラウザーの設定に合わせる",
    marketing: "お知らせやご案内を受け取る",
    credit: "残高",
    since: "ご利用開始日",
  },
  email: {
    title: "メールアドレス",
    next: "新しいメールアドレス",
    hint: "今後はこのアドレスでログインします。確認用のリンクをこのアドレスにお送りします。",
    password: "パスワード",
    save: "アドレスを変更する",
    done: "アドレスを変更しました。お送りしたリンクから確認をお願いします。",
  },
  contacts: {
    intro: "担当者は自分のパスワードでログインし、許可された操作を行えます。メールの控えを受け取ることもできます。",
    add: "担当者を追加する",
    edit: "担当者の編集",
    canSignIn: "ログインを許可する",
    canSignInHint: "パスワード設定用のリンクを担当者にお送りします。",
    permissions: "利用できる項目",
    copies: "控えを受け取るメール",
    lastLogin: "最終ログイン",
    never: "なし",
    question: (name: string) => `${name} 様を削除しますか？`,
    consequence: "この担当者はログインできなくなり、メールも届かなくなります。",
  },
  mails: {
    intro: "お客様と担当者の方にお送りしたメールです。",
    subject: "件名",
    to: "宛先",
    date: "日時",
  },
};
