import type { CustomerTexts } from "../../en/customer/index.ts";

export const support: CustomerTexts["support"] = {
  tickets: {
    subject: "主题",
    department: "部门",
    state: "状态",
    lastReply: "最新消息时间",
    empty: "您还没有联系过我们。",
  },
  question: {
    visitor: "如果您有账户，请先登录，这样我们就能知道您指的是哪项服务。",
    email: "电子邮箱",
    emailHint: "我们会将回复发送到此邮箱。",
    department: "部门",
    service: "相关服务",
    noService: "无特定服务",
    subject: "主题",
    message: "内容",
    priority: "优先级",
    send: "发送",
    nobody: "目前暂不接收消息。",
  },
  ticket: {
    sent: "谢谢。我们已收到您的消息。",
    number: "编号",
    guest: "只有通过本页的网址才能返回此处。我们就此工单发送的邮件中也有该网址。",
    you: "您",
    reply: "回复我们",
    live: "新的回复会自动显示在此处。",
    closed: "此工单已关闭。如果您再次回复，工单将重新打开。",
    solved: "问题都解决了吗？您可以关闭此工单，发送新消息即可重新打开。",
    close: "关闭工单",
    rate: "您对这条回复满意吗？",
  },
};
