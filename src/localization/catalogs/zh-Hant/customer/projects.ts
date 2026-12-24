import type { CustomerTexts } from "../../en/customer/index.ts";

/** The texts of the pages about the projects of the customer. */
export const projects: CustomerTexts["projects"] = {
  title: "專案",
  state: "狀態",
  progress: "進度",
  empty: "沒有專案",
  noFiles: "沒有檔案",
  all: "全部",
  open: "進行中",
  done: "完成",
  begin: "開始",
  fee: "費用",
  upload: "上傳",
  source: "來源",
  confirm: "確認",
  giveBack: "退回",
  note: "備註",
  reply: "訊息",
  hourly: (price) => `${price} / 小時`,
  forTime: (price, hours) => `${price}，${hours}`,
  ofLimit: (sofar, limit) => (limit === null ? sofar : `${sofar} / ${limit}`),
  ticket: (number) => `工單 ${number}`,
  settled: "任務完成",
  handedBack: "退回給支援團隊",
};
