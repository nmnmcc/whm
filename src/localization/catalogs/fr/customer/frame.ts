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
  switchAccount: "Changer de compte",
  privacy: "Politique de confidentialité",
  others: {
    title: "Services d’autres éditeurs",
    text: (company: string, names: string) =>
      `${company} souhaite utiliser ${names} sur ces pages. Ces services peuvent enregistrer des cookies et savoir quelles pages vous consultez.`,
    allow: "Autoriser",
    decline: "Refuser",
    choose: "Choix de confidentialité",
  },
  closed: {
    title: "Nous revenons tout de suite",
    text: "Ces pages sont fermées pour maintenance. Veuillez revenir plus tard.",
    toOthers: "Seule l’équipe voit cette page en ce moment. Les pages des clients sont fermées.",
  },
  issues: {
    since: (moment: string): string => `Depuis le ${moment}`,
    planned: (moment: string): string => `Prévu à partir du ${moment}`,
    close: (issue: string): string => `Fermer l’avis : ${issue}`,
  },
  unverified: "Veuillez confirmer votre adresse e-mail à l’aide du lien que nous vous avons envoyé.",
  sendAgain: "Renvoyer le lien",
  sent: "Le lien a été envoyé.",
  stopActing: "Revenir au client",
  acting: (staff: string, customer: string) =>
    `${staff} agit pour ${customer}. Tout ce qui est fait ici est consigné comme fait par l’équipe.`,
};
