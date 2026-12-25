import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  history: "Historique",
  areas: {
    products: "Produits",
    billing: "Factures",
    support: "Assistance",
    account: "Compte",
  },
  terms: "Conditions générales",
  switchAccount: "Changer de compte",
  privacy: "Politique de confidentialité",
  accept: <A>(terms: A, privacy: A | null): ReadonlyArray<A | string> =>
    privacy === null ? ["Accepter les ", terms] : ["Accepter les ", terms, " et la ", privacy],
  others: {
    title: "Services tiers",
    text: (names: string) => `${names} : cookies et pages visitées`,
    allow: "Autoriser",
    decline: "Refuser",
    choose: "Choix de confidentialité",
  },
  closed: {
    title: "Maintenance",
    toOthers: "Fermé aux clients, ouvert à l’équipe",
  },
  issues: {
    since: (moment: string): string => `Depuis le ${moment}`,
    planned: (moment: string): string => `Prévu à partir du ${moment}`,
    close: (issue: string): string => `Fermer l’avis : ${issue}`,
  },
  unverified: "Adresse e-mail non confirmée",
  sendAgain: "Renvoyer le lien",
  sent: "Lien envoyé",
  /** What stands above every page while staff see the account as its customer does. */
  errand: {
    title: "Accès de l’équipe",
    readOnly: "Lecture seule",
    mayChange: "Avec modifications",
    left: (time: string) => `encore ${time}`,
    allow: "Autoriser les modifications",
    end: "Terminer",
  },
};
