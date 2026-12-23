import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  title: "Übersicht",
  about: (company: string): string => `Produkte und Support von ${company}`,
  websites: "Websites",
  websitesAndServices: "Websites und Dienste",
  website: "Website",
  product: "Produkt",
  plan: "Tarif",
  space: "Speicherplatz",
  certificate: "Zertifikat",
  renewal: "Verlängerung",
  noWebsites: "Keine Websites",
  noTickets: "Keine offenen Anfragen",
  endsOn: (day: string) => `Endet am ${day}`,
  offers: "Produkte",
  allOffers: "Alle",
};
