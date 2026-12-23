import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  title: "Vue d’ensemble",
  about: (company: string): string => `Produits et assistance de ${company}`,
  websites: "Sites web",
  websitesAndServices: "Sites web et services",
  website: "Site web",
  product: "Produit",
  plan: "Offre",
  space: "Espace disque",
  certificate: "Certificat",
  renewal: "Renouvellement",
  noWebsites: "Aucun site web",
  noTickets: "Aucune demande en cours",
  endsOn: (day: string) => `Prend fin le ${day}`,
  offers: "Produits",
  allOffers: "Tous",
};
