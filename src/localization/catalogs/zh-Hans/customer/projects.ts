import type { CustomerTexts } from "../../en/customer/index.ts";

/** The texts of the pages about the projects of the customer. */
export const projects: CustomerTexts["projects"] = {
  title: "项目",
  state: "状态",
  progress: "进度",
  empty: "没有项目",
  noFiles: "没有文件",
  all: "全部",
  open: "进行中",
  done: "完成",
  begin: "开始",
  fee: "费用",
  upload: "上传",
  source: "来源",
  confirm: "确认",
  giveBack: "退回",
  note: "备注",
  reply: "消息",
  hourly: (price) => `${price} / 小时`,
  forTime: (price, hours) => `${price}，${hours}`,
  ofLimit: (sofar, limit) => (limit === null ? sofar : `${sofar} / ${limit}`),
  ticket: (number) => `工单 ${number}`,
  settled: "任务完成",
  handedBack: "退回给支持团队",
};
