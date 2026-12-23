import type { CustomerTexts } from "../../en/customer/index.ts";

export const products: CustomerTexts["products"] = {
  all: "Tous",
  parts: { website: "Sites web", domain: "Noms de domaine", service: "Services", ended: "Terminés" },
  kinds: { website: "Site web", domain: "Nom de domaine", service: "Service" },
  name: "Nom",
  kind: "Type",
  used: "Utilisation",
  automatic: "Auto",
  on: "Activé",
  off: "Désactivé",
  once: "Paiement unique",
  search: "Nom ou nom de domaine",
  renewals: { automatic: "Automatique", manual: "Manuel", soon: (days: string) => `Dans les ${days} jours` },
  empty: "Aucun produit",
  export: "Exporter",
  renew: "Renouveler",
  turnOn: "Activer le renouvellement automatique",
  turnOff: "Désactiver le renouvellement automatique",
  turnedOff: "Chaque produit prend fin avec la période payée",
  domainSettings: "Paramètres des domaines",
  perYears: (price: string, years: string) => `${price} / ${years} ans`,
};
