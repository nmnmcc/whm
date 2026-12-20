import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `${company} : actualités`,
  network: (company) => `${company} : état du réseau`,
  issue: (title, status) => `${title} (${status})`,
};
