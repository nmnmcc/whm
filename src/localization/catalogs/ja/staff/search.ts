import type { Count } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

export const search: StaffTexts["search"] = {
  label: "すべてを検索",
  keys: "どのページでも / キーで検索を開けます。",
  found: (count: Count) => `${count.text} 件`,
  pages: "ページ",
  cards: "登録済みのカード",
  tooShort: "3文字以上（漢字・かなは2文字以上）入力してください。",
  nothing: "見つかりませんでした。",
  all: "すべての結果を表示",
  list: "一覧をすべて表示",
  what: "顧客と担当者は名前、会社名、メールアドレス、電話番号、税番号で、サービスはドメイン、ユーザー名、IPアドレスで検索できます。支払いは決済サービス側の番号、登録済みのカードは下4桁、そのほかは番号や名前で見つかります。wsctl のエラーは、表示されたコードで見つかります。",
};
