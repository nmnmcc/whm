import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `${company} : actualités`,
  network: (company) => `${company} : état du réseau`,
  maintenance: (company) => `${company} : maintenance`,
  issue: (title, status) => `${title} (${status})`,
};
