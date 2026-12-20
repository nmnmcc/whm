import type { CustomerTexts } from "../../en/customer/index.ts";

export const content: CustomerTexts["content"] = {
  news: {
    empty: "お知らせはまだありません。",
    all: "お知らせ一覧",
    archive: "月別",
    share: "共有",
    feed: "フィード",
  },
  help: {
    search: "お探しの内容を入力してください",
    empty: "記事はまだありません。",
    found: (search) => `「${search}」の検索結果`,
    nothing: "見つかりませんでした。別の言葉でお試しください。",
    all: "すべてのトピック",
    path: "現在の位置",
    changed: "最終更新",
    useful: "この記事は役に立ちましたか？",
    thanks: "ご協力ありがとうございます。",
    sorry: "お役に立てず申し訳ありません。どうぞお気軽にお問い合わせください。",
    ask: "お探しの情報が見つかりませんか？",
    files: "ファイル",
    elsewhere: "外部サイト",
    tags: "タグ",
    related: "関連記事",
    tagged: (tag) => `「${tag}」タグの記事`,
    votes: (useful, all) => `${all}人中${useful}人が「役に立った」と回答しています。`,
  },
  status: {
    kind: "種類",
    calm: "現在確認されている問題はありません。",
    current: "現在と今後の予定",
    past: "過去の情報",
    begin: "開始",
    end: "終了",
  },
};
