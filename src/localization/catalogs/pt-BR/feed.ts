import type { Messages } from "../../Messages.ts";

export const feed: Messages["feed"] = {
  news: (company) => `Novidades de ${company}`,
};
