import type { StaffTexts } from "../../en/staff/index.ts";

export const content: StaffTexts["content"] = {
  announcements: {
    add: "新增公告",
    edit: "編輯公告",
    title: "標題",
    body: "內文",
    published: "發布",
    publishedHint: "未發布時只有工作人員可見。",
    publishedAt: "日期",
    publishedAtHint: "如果是未來的時間，屆時才會顯示。",
    state: "狀態",
    draft: "草稿",
    planned: "排程發布",
    public: "已公開",
    question: (name: string) => `要刪除「${name}」嗎？`,
    consequence: "公告將對所有人消失，且無法復原。",
  },
};
