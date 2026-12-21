import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    overview: "Übersicht",
    customers: "Kundschaft",
    sales: "Verkauf",
    billing: "Abrechnung",
    support: "Support",
    catalog: "Katalog",
    setup: "Einrichtung",
    reports: "Berichte",
  },
  /** The button that leads to whatever staff make every day. */
  create: "Neu",
  waiting: (count) => `Wartend: ${count}`,
  closed: "Die Seiten für die Kundschaft sind geschlossen.",
};
