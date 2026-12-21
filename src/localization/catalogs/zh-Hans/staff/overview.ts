import type { StaffTexts } from "../../en/staff/index.ts";

export const overview: StaffTexts["overview"] = {
  waiting: "待处理",
  quiet: "没有待处理的事项，可以歇一歇了。",
  orders: "待审核的订单",
  tickets: "待回复的工单",
  cancellations: "取消申请",
  services: "尚未开通的服务",
  failures: "失败的任务",
  invoices: "逾期账单",
  running: "运行概况",
  activeServices: "使用中的服务",
  activeDomains: "使用中的域名",
  activeCustomers: "活跃客户",
  income: "收入",
  today: "今天",
  month: "本月",
  newRelease: {
    title: (version: string) => `wsctl ${version} 已发布`,
    about: (running: string, day: string) =>
      `发布于 ${day}。此安装运行的是 ${running}。更新由运维人员进行，步骤见手册（英文）中的“Updates”。`,
    whatIsNew: "新功能",
  },
};
