import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `${company} 新闻`,
  network: (company) => `${company} 网络状态`,
  maintenance: (company) => `${company} 维护`,
  issue: (title, status) => `${title}（${status}）`,
};
