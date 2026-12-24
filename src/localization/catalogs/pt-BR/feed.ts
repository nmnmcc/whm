import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `Novidades de ${company}`,
  network: (company) => `Status da rede de ${company}`,
  maintenance: (company) => `Manutenções de ${company}`,
  issue: (title, status) => `${title} (${status})`,
};
