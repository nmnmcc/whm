import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `Neuigkeiten von ${company}`,
  network: (company) => `Netzwerkstatus von ${company}`,
  issue: (title, status) => `${title} (${status})`,
};
