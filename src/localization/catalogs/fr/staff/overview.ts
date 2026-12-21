import type { StaffTexts } from "../../en/staff/index.ts";

export const overview: StaffTexts["overview"] = {
  waiting: "À traiter",
  quiet: "Rien n’attend. Profitez du calme.",
  orders: "Commandes à examiner",
  tickets: "Demandes à traiter",
  cancellations: "Demandes de résiliation",
  services: "Services pas encore créés",
  failures: "Tâches en échec",
  invoices: "Factures en retard",
  running: "Ce qui est actif",
  activeServices: "Services actifs",
  activeDomains: "Noms de domaine actifs",
  activeCustomers: "Clients actifs",
  income: "Revenus",
  today: "Aujourd’hui",
  month: "Ce mois-ci",
  newRelease: {
    title: (version: string) => `wsctl ${version} est disponible`,
    about: (running: string, day: string) =>
      `Cette version a été publiée le ${day}. Cette installation fonctionne avec la version ${running}. Sa mise à jour revient à qui l’exploite, comme l’explique le manuel (en anglais) sous « Updates ».`,
    whatIsNew: "Nouveautés",
  },
};
