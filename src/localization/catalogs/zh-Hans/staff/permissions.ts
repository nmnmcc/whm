import type { StaffTexts } from "../../en/staff/index.ts";

export const permissions: StaffTexts["permissions"] = {
  everything: "全部内容，包括将来新增的",
  nothing: "暂无",
  areas: {
    customers: "客户",
    orders: "订单",
    billing: "账务",
    services: "服务与域名",
    support: "支持",
    catalog: "产品目录",
    content: "内容",
    reports: "报表",
    settings: "设置",
    admins: "管理员",
    logs: "日志",
    projects: "项目",
  },
  verbs: {
    look: "查看",
    change: "更改",
    delete: "删除",
  },
  special: {
    "customers.close": "关闭账户",
    "customers.access": "决定谁可以登录、谁接收邮件",
    "customers.act": "以客户身份操作其账户",
    "billing.refunds": "退还付款",
    "services.passwords": "查看和设置密码与转移码，登录控制面板",
    "services.commands": "向控制面板和注册商下达操作",
    "projects.all": "所有项目，而不仅是自己的",
    "projects.create": "创建项目",
    "projects.edit": "编辑项目、其关联及他人的工时",
    "projects.bill": "按工时计费",
    "settings.panels": "登录服务器的控制面板",
  },
  granted: (area: string, what: string) => `${area}：${what}`,
};
