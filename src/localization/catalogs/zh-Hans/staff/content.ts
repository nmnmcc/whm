import type { StaffTexts } from "../../en/staff/index.ts";

export const content: StaffTexts["content"] = {
  announcements: {
    add: "新建公告",
    edit: "编辑公告",
    title: "标题",
    body: "正文",
    published: "发布",
    publishedHint: "未发布时只有工作人员可见。",
    publishedAt: "日期",
    publishedAtHint: "如果是将来的时间，届时才会显示。",
    state: "状态",
    draft: "草稿",
    planned: "定时发布",
    public: "已公开",
    question: (name: string) => `要删除“${name}”吗？`,
    consequence: "公告将对所有人消失，且无法恢复。",
  },
};
