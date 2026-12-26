import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `${company} 最新消息`,
  network: (company) => `${company} 網路狀態`,
  maintenance: (company) => `${company} 維護`,
  calendar: (company) => `${company} 行事曆`,
  due: (what, name) => `${what}：${name}`,
  issue: (title, status) => `${title}（${status}）`,
};
