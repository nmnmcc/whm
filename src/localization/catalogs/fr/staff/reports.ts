import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Argent",
    customers: "Clients et ventes",
    operations: "Exploitation",
    logs: "Journaux",
  },
  logs: {
    Activities: "Qui a fait quoi, et quand.",
    ModuleCalls:
      "Ce qui a été échangé avec les panneaux, les bureaux d’enregistrement et les prestataires de paiement.",
    Mails: "Chaque e-mail envoyé, et s’il est arrivé.",
    IncomingMails: "Chaque e-mail reçu, et ce qu’il est devenu.",
    Failures: "Les tâches qui ont échoué et attendent quelqu’un.",
  },
  find: "Rechercher un rapport",
  present: (value: string) => `Au ${value}`,
  download: "Télécharger le tableau (CSV)",
  incomplete: (value: string) => `Seules les ${value} premières lignes sont affichées. Le fichier les contient toutes.`,
  chart: {
    role: "graphique",
    legend: "Ce qui est affiché",
    inCurrency: (what: string, currency: string) => `${what} (${currency})`,
    largest: (value: string) => `Les ${value} plus grands. Le tableau les contient tous.`,
  },
  empty: "Il ne s’est rien passé pendant cette période.",
  change: {
    against: (period: string) => `comparé à ${period}`,
    more: (share: string) => `${share} de plus`,
    less: (share: string) => `${share} de moins`,
    same: "Comme avant",
    fromNothing: "Rien avant",
  },
};
