import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    closed: "新規アカウントは受け付けていません",
    withOrder: "新規アカウントはご注文時に作成",
    known: "既存のアカウントでログイン",
    currency: "通貨",
    currencyHint: "後から変更できません",
    create: "アカウントを作成",
    elsewhere: (provider: string) => `${provider} でログイン`,
    emailHint: "別のアドレスは確認が必要です",
  },
  elsewhere: {
    or: "または",
    with: (name: string) => `${name}で続ける`,
    working: "ログイン中…",
    cancelled: "ログインをキャンセルしました",
    again: "ログイン",
    unknown: "連携しているアカウントはありません",
    register: "アカウントを作成",
    connectLater: "既存のアカウントは「ログインとセキュリティ」で連携",
  },
  verify: {
    confirm: "確認",
    done: "メールアドレスを確認しました",
  },
  invitation: {
    intro: (account: string, company: string) => `${company} の ${account} のアカウント`,
    asYou: (name: string, email: string) => `ログイン中：${name}、${email}`,
    accept: "承諾",
    emailHint: "別のアドレスは確認が必要です",
    join: "承諾",
    known: "ログインして承諾",
  },
  servicePassword: {
    once: (time: string) => `1 回だけ表示可能、${time} まで`,
    show: "パスワードを表示する",
  },
  unsubscribe: {
    intro: "請求書とサービスに関する連絡は引き続き届きます",
    confirm: "配信を停止",
    done: "配信を停止しました",
  },
};
