import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Argent",
    customers: "Clients et ventes",
    operations: "Exploitation",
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
