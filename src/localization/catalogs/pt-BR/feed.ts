import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `Novidades de ${company}`,
  network: (company) => `Status da rede de ${company}`,
  maintenance: (company) => `Manutenções de ${company}`,
  calendar: (company) => `Calendário de ${company}`,
  due: (what, name) => `${what}: ${name}`,
  issue: (title, status) => `${title} (${status})`,
};
