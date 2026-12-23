import type { CustomerTexts } from "../../en/customer/index.ts";

export const renewals: CustomerTexts["renewals"] = {
  product: "Produit",
  day: "Date",
  automatic: "Renouvellement automatique",
  turnedOn: (name: string) => `${name} : renouvellement automatique activé`,
  turnedOff: (name: string) => `${name} : renouvellement automatique désactivé`,
  domain: "Nom de domaine",
  empty: "Aucun renouvellement",
  nextCharge: "Prochain prélèvement",
  inAYear: "Total sur 12 mois",
  monthly: (currency: string) => `Par mois, ${currency}`,
  times: (count: string, price: string) => `${count} × ${price}`,
  total: "Total",
  form: {
    title: (name: string) => `Renouveler ${name}`,
    several: (count: string) => `Renouveler ${count} produits`,
    until: "Payé jusqu’au",
    otherWay: "Payer autrement",
    tooEarly: "Non renouvelable aujourd’hui",
    invoiced: "Facture non payée",
    renewed: (name: string) => `${name} renouvelé`,
    invoice: "Facture",
  },
};
