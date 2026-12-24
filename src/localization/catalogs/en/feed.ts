import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `News from ${company}`,
  network: (company) => `Network status of ${company}`,
  maintenance: (company) => `Maintenance at ${company}`,
  issue: (title, status) => `${title} (${status})`,
};
