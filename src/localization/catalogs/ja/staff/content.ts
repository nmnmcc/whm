import type { StaffTexts } from "../../en/staff/index.ts";

export const content: StaffTexts["content"] = {
  announcements: {
    add: "お知らせを追加する",
    edit: "お知らせの編集",
    title: "タイトル",
    body: "本文",
    published: "公開する",
    publishedHint: "公開しない場合は、スタッフだけが見られます。",
    publishedAt: "日時",
    publishedAtHint: "未来の日時を指定すると、それまでは表示されません。",
    state: "状態",
    draft: "下書き",
    planned: "公開予定",
    public: "公開中",
    question: (name: string) => `「${name}」を削除しますか？`,
    consequence: "すべての人から見えなくなり、元に戻すことはできません。",
  },
};
