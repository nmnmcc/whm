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
    net: (value: string) => `每月净收入（${value}）`,
    newCustomers: "每月新客户",
    orders: "每月订单",
  },
};
