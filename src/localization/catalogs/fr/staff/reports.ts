import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Argent",
    customers: "Clients et ventes",
    operations: "Exploitation",
    logs: "Journaux",
  },
  logs: {
    Health: "Ce qui demande votre attention, et ce sur quoi wsctl fonctionne.",
    DailyWork: "Ce que les tâches quotidiennes ont fait chaque jour, et si elles ont tourné à l’heure.",
    Activities: "Qui a fait quoi, et quand.",
    ModuleCalls:
      "Ce qui a été échangé avec les panneaux, les bureaux d’enregistrement et les prestataires de paiement.",
    Mails: "Chaque e-mail envoyé, et s’il est arrivé.",
    IncomingMails: "Chaque e-mail reçu, et ce qu’il est devenu.",
    Failures: "Les tâches qui ont échoué et attendent quelqu’un.",
  },
  find: "Rechercher un rapport",
  from: "Du",
  until: "Au",
  present: (value: string) => `Au ${value}`,
  download: "Télécharger le tableau (CSV)",
  incomplete: (value: string) => `Seules les ${value} premières lignes sont affichées. Le fichier les contient toutes.`,
  chart: {
    net: (value: string) => `Revenu net par mois en ${value}`,
    newCustomers: "Nouveaux clients par mois",
    orders: "Commandes par mois",
  },
};
