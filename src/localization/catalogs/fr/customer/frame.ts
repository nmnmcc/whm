import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  areas: {
    services: "Services",
    domains: "Noms de domaine",
    billing: "Facturation",
    support: "Assistance",
    account: "Compte",
  },
  terms: "Conditions générales",
  privacy: "Politique de confidentialité",
  unverified: "Veuillez confirmer votre adresse e-mail à l’aide du lien que nous vous avons envoyé.",
  sendAgain: "Renvoyer le lien",
  sent: "Le lien a été envoyé.",
  stopActing: "Revenir au client",
  acting: (staff: string, customer: string) =>
    `${staff} agit pour ${customer}. Tout ce qui est fait ici est consigné comme fait par l’équipe.`,
};
