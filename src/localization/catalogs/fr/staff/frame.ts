import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    customers: "Clients",
    sales: "Ventes",
    billing: "Facturation",
    support: "Assistance",
    content: "Contenus",
    catalog: "Catalogue",
    setup: "Configuration",
    reports: "Rapports",
    logs: "Journaux",
  },
  /** The button that leads to whatever staff make every day. */
  create: "Nouveau",
  waiting: (count) => `En attente : ${count}`,
};
