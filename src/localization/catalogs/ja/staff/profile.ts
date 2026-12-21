import type { StaffTexts } from "../../en/staff/index.ts";

export const profile: StaffTexts["profile"] = {
  own: {
    name: "名前",
    nameHint: "お問い合わせへの返信に表示されます。",
    language: "言語",
    languageHint: "このサイトと、あなたに届くメールの言語です。",
    timeZone: "タイムゾーン",
    timeZoneNone: "ブラウザーの設定に合わせる",
    signature: "お問い合わせの署名",
    signatureHint: "あなたの回答すべての末尾に付きます。",
    afterAnswer: "お問い合わせに回答したあと",
    afterAnswers: { stay: "そのまま表示", list: "一覧に戻る", next: "次の回答待ちに進む" },
    notices: "メールで受け取る通知",
    noticesHint:
      "役割で閲覧できる内容だけが通知されます。お問い合わせは部署の全員に通知され、担当者が決まった後はその担当者だけに通知されます。",
    notice: {
      tickets: "お問い合わせの新しいメッセージ",
      orders: "新規注文",
      cancellations: "顧客からの解約申請",
      todos: "手作業が必要なドメインの処理",
      summary: "日次処理の結果",
      customers: "顧客による登録情報の変更",
      failures: "失敗した処理",
      security: "スタッフのログイン失敗の多発",
      domains: "レジストラとの差異",
    },
  },
  keys: {
    intro:
      "API キーを使うと、プログラムから API を利用できます。できることはここで選んだ範囲に限られ、ご自身の権限を超えることはありません。",
    manual: "API でできること（OpenAPI）",
    add: "新しいキー",
    description: "用途",
    descriptionHint: "後でキーを見分けるための名前です。",
    networks: "使用を許可する接続元",
    networksHint:
      "1 行に 1 件ずつ、203.0.113.7 や 2001:db8::/32 のように入力してください。空欄の場合はどこからでも使えます。",
    permissions: "できること",
    uses: "実行した操作",
    create: "キーを作成する",
    fresh: "新しいキー",
    freshHint: "今すぐコピーして、安全な場所に保管してください。二度と表示されません。",
    header: "プログラムは、リクエストごとに次のヘッダーで送信します。",
    kept: "コピーしました",
    anywhere: "制限なし",
    createdAt: "作成日時",
    lastUsedAt: "最終使用日時",
    never: "未使用",
    question: (name: string) => `キー「${name}」を削除しますか？`,
    consequence: "このキーを使うプログラムは、すぐに動作しなくなります。",
  },
};
