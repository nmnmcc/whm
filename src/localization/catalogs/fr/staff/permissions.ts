import type { StaffTexts } from "../../en/staff/index.ts";

export const permissions: StaffTexts["permissions"] = {
  everything: "Tout, aujourd’hui comme à l’avenir",
  nothing: "Rien pour l’instant",
  areas: {
    customers: "Clients",
    orders: "Commandes",
    billing: "Facturation",
    services: "Services et domaines",
    support: "Assistance",
    catalog: "Catalogue",
    content: "Contenus",
    reports: "Rapports",
    settings: "Paramètres",
    admins: "Comptes d’administration",
    logs: "Journaux",
    projects: "Projets",
  },
  verbs: {
    look: "Voir",
    change: "Modifier",
    delete: "Supprimer",
  },
  special: {
    "customers.close": "Fermer des comptes",
    "customers.access": "Décider qui peut se connecter et qui reçoit les e-mails",
    "customers.act": "Agir à la place d’un client dans son compte",
    "billing.refunds": "Rembourser des paiements",
    "services.passwords": "Voir et définir les mots de passe et les codes de transfert, se connecter aux panneaux",
    "services.commands": "Donner des ordres aux panneaux et aux registrars",
    "projects.all": "Tous les projets, pas seulement les siens",
    "projects.create": "Créer des projets",
    "projects.edit": "Modifier les projets, leurs liens et le temps des autres",
    "projects.bill": "Facturer le temps passé",
    "settings.panels": "Connexion aux panneaux des serveurs",
  },
  granted: (area: string, what: string) => `${area} : ${what}`,
};
