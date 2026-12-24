import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  consequences: {
    mails: "邮件",
    suspension: (service: string) => `暂停 ${service}`,
    never: "不暂停",
  },
  related: "相关",
  areas: {
    overview: "工作台",
    customers: "客户",
    sales: "销售",
    billing: "账务",
    support: "支持",
    catalog: "产品",
    operations: "运行",
    reports: "报表",
    setup: "设置",
  },
  groups: {
    notes: "便笺",
    mailing: "群发邮件",
    changes: "变更与取消",
    payments: "收款",
    balances: "余额与更正",
    files: "文件",
    extras: "选项与附加服务",
    health: "状态",
    work: "自动任务",
    records: "记录",
  },
  keys: {
    title: "快捷键",
    list: "列表",
    everywhere: "全局",
    jumps: "跳转",
    next: "下一行",
    previous: "上一行",
    open: "打开",
    tick: "勾选",
    ends: "首行、末行",
    send: "保存、发送",
    control: "Ctrl",
  },
  /** The button that leads to whatever staff make every day. */
  create: "新建",
  nouns: {
    todo: "待办",
    event: "日程",
    note: "便笺",
  },
  forbidden: {
    needed: "需要的权限",
    address: "地址",
  },
  waiting: (count) => `待处理：${count}`,
  closed: "客户页面已关闭",
};
