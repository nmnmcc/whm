import type { Count } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

export const search: StaffTexts["search"] = {
  label: "すべてを検索",
  found: (count: Count) => `${count.text} 件`,
  pages: "ページ",
  cards: "登録済みのカード",
  tooShort: "3 文字以上（漢字・かなは 2 文字以上）",
  nothing: "該当なし",
  all: "すべての結果を表示",
  nouns: { contact: "連絡先", payment: "入金", card: "登録済みのカード", mistake: "wsctl のエラー" },
  changed: "最終更新",
  atLeast: (count) => `${count}+`,
};
