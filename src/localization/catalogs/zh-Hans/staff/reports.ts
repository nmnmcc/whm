import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "财务",
    customers: "客户与销售",
    operations: "运营",
    logs: "日志",
  },
  logs: {
    Health: "需要关注的事项，以及 wsctl 的运行环境。",
    DailyWork: "每日任务每天完成了什么，以及是否按时运行。",
    Activities: "谁在什么时候做了什么。",
    ModuleCalls: "与控制面板、注册商和支付平台之间的通信。",
    Mails: "发出的每封邮件，以及是否送达。",
    IncomingMails: "收到的每封邮件，以及处理结果。",
    Failures: "失败后等待处理的任务。",
  },
  find: "查找报表",
  from: "从",
  until: "到",
  present: (value: string) => `截至 ${value}`,
  download: "下载表格（CSV）",
  incomplete: (value: string) => `仅显示前 ${value} 行，文件中包含全部内容。`,
  chart: {
    role: "图表",
    legend: "显示内容",
    inCurrency: (what: string, currency: string) => `${what}（${currency}）`,
    largest: (value: string) => `仅显示最大的 ${value} 项，表格中有全部数据。`,
  },
  span: "时间段",
  spans: {
    this_month: "本月",
    last_month: "上月",
    this_quarter: "本季度",
    this_year: "今年",
    twelve_months: "最近 12 个月",
  },
  byDays: "选择日期",
  empty: "此时间段内没有数据。",
  change: {
    against: (period: string) => `对比 ${period}`,
    more: (share: string) => `增加 ${share}`,
    less: (share: string) => `减少 ${share}`,
    same: "没有变化",
    fromNothing: "此前没有",
  },
};
