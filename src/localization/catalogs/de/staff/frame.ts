import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    customers: "Kundschaft",
    sales: "Verkauf",
    billing: "Abrechnung",
    support: "Support",
    content: "Inhalte",
    catalog: "Katalog",
    setup: "Einrichtung",
    reports: "Berichte",
    logs: "Protokolle",
  },
  /** The button that leads to whatever staff make every day. */
  create: "Neu",
  waiting: (count) => `Wartend: ${count}`,
};
