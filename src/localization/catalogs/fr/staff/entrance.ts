import type { StaffTexts } from "../../en/staff/index.ts";

export const entrance: StaffTexts["entrance"] = {
  installation: {
    administrator: "Administration",
    company: "Entreprise",
    pagesIn: "Langue de l’administration",
    vat: "TVA",
    noVat: "Aucune",
    setUp: "Configurer",
    left: (time) => `Le lien expire dans ${time}`,
    expired: "Lien expiré",
    unknown: "Lien non valide",
    isDone: "wsctl est configuré",
    since: "Expiré",
    next: "Nouveau lien",
    hourly: "Journal du serveur, chaque heure",
    log: "Journal avec Docker",
  },
  joining: {
    madeBy: "Créé par",
    role: "Rôle",
    until: "Valable jusqu’au",
    withAuthenticator: "Mot de passe et application d’authentification",
    accept: "Accepter",
  },
};
