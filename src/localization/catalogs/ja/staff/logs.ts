import type { StaffTexts } from "../../en/staff/index.ts";

export const logs: StaffTexts["logs"] = {
  when: "日時",
  activities: {
    what: "内容",
    who: "操作した人",
    withKey: (key: string) => `キー「${key}」を使用`,
    customer: "顧客",
    ofOne: "1 件の顧客に関する履歴だけを表示しています。",
    ofPerson: "1 人のユーザーのログインに関する履歴だけを表示しています。",
    ofKey: "1 つの API キーを使ったプログラムの操作だけを表示しています。",
    ofAll: "すべての履歴を表示する",
    admin: "操作したスタッフ",
  },
  calls: {
    intro:
      "whm がコントロールパネル、レジストラ、決済サービスに送った内容と、その応答です。パスワードやキーは含まれません。",
    module: "モジュール",
    result: "結果",
    failed: "失敗",
    succeeded: "成功",
    request: "リクエスト",
    response: "応答",
  },
  mails: {
    intro: "パスワードやログイン用リンクなど、秘密の内容は除いて保存しています。",
    subject: "件名",
    to: "宛先",
    date: "日時",
    state: "状態",
    sent: "送信済み",
    waiting: "送信中",
    failed: "送信失敗",
    error: "送信できなかった理由",
    toCustomer: "顧客のページへ",
  },
  failures: {
    intro: "何度か試しても完了しなかった処理です。原因を取り除いてから、もう一度実行してください。",
    none: "失敗した処理はありません。",
    task: "処理",
    trouble: "失敗した理由",
    fault: "whm の内部エラー：",
    dismiss: "破棄する",
    question: "この処理を破棄しますか？",
    consequence: "再実行されなくなります。必要な作業は手動で行ってください。",
  },
  daily: {
    title: "日次処理",
    about:
      "請求書の発行、お知らせ、停止、更新は一日に一度行われます。今すぐ実行することもできます。同じ処理が二重に行われることはありません。",
    order: "今すぐ実行する",
    ordered: "実行を開始しました。失敗した処理は上の一覧に表示されます。",
  },
};
