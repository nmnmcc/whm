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
    "billing.disputes": "查看有争议的付款",
    "billing.disputes.answer": "提交证据答复争议",
    "billing.disputes.close": "放弃争议",
    "billing.balances": "查看支付平台的余额",
    "services.passwords": "查看和设置密码与转移码，登录控制面板",
    "services.commands": "向控制面板和注册商下达操作",
  },
  granted: (area: string, what: string) => `${area}：${what}`,
};
