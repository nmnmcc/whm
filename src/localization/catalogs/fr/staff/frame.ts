import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    overview: "Vue d’ensemble",
    customers: "Clients",
    sales: "Ventes",
    billing: "Facturation",
    support: "Assistance",
    catalog: "Catalogue",
    setup: "Configuration",
    reports: "Rapports",
  },
  /** The button that leads to whatever staff make every day. */
  create: "Nouveau",
  waiting: (count) => `En attente : ${count}`,
  closed: "Les pages des clients sont fermées.",
};
