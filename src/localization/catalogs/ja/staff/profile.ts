import type { StaffTexts } from "../../en/staff/index.ts";

export const profile: StaffTexts["profile"] = {
  own: {
    name: "名前",
    nameHint: "お問い合わせへの返信に表示されます。",
    language: "言語",
    languageHint: "このサイトと、あなたに届くメールの言語です。",
    timeZone: "タイムゾーン",
    timeZoneNone: "ブラウザーの設定に合わせる",
  },
  keys: {
    intro: "API キーを使うと、あなたがここで行える操作をプログラムから実行できます。",
    manual: "API でできること（OpenAPI）",
    add: "新しいキー",
    description: "用途",
    descriptionHint: "後でキーを見分けるための名前です。",
    networks: "使用を許可する接続元",
    networksHint:
      "1 行に 1 件ずつ、203.0.113.7 や 2001:db8::/32 のように入力してください。空欄の場合はどこからでも使えます。",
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
