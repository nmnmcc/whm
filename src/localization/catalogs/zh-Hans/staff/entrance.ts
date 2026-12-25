import type { StaffTexts } from "../../en/staff/index.ts";

export const entrance: StaffTexts["entrance"] = {
  installation: {
    administrator: "管理员",
    company: "公司",
    pagesIn: "后台语言",
    vat: "增值税",
    noVat: "无",
    setUp: "完成设置",
    left: (time) => `链接剩余 ${time}`,
    expired: "链接已过期",
    unknown: "链接无效",
    isDone: "wsctl 已完成设置",
    since: "过期时间",
    next: "新链接",
    hourly: "服务器日志，每小时更新",
    log: "Docker 日志",
  },
  joining: {
    madeBy: "新建人",
    role: "角色",
    until: "有效至",
    withAuthenticator: "密码和身份验证器",
    accept: "接受",
  },
};
