import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `${company}からのお知らせ`,
  network: (company) => `${company}のネットワーク状況`,
  maintenance: (company) => `${company}のメンテナンス`,
  issue: (title, status) => `${title}（${status}）`,
};
