import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  consequences: {
    mails: "E-mails",
    suspension: (service: string) => `Suspension de ${service}`,
    never: "Pas de suspension",
  },
  related: "Éléments liés",
  areas: {
    overview: "Bureau",
    customers: "Clients",
    sales: "Ventes",
    billing: "Facturation",
    support: "Assistance",
    catalog: "Produits",
    operations: "Exploitation",
    reports: "Rapports",
    setup: "Paramètres",
  },
  groups: {
    notes: "Notes",
    mailing: "Envois groupés",
    changes: "Modifications et résiliations",
    payments: "Paiements",
    balances: "Crédits et avoirs",
    files: "Fichiers",
    extras: "Options et suppléments",
    health: "État",
    work: "Tâches automatiques",
    records: "Journaux",
  },
  keys: {
    title: "Raccourcis clavier",
    list: "Listes",
    everywhere: "Partout",
    jumps: "Aller à",
    next: "Ligne suivante",
    previous: "Ligne précédente",
    open: "Ouvrir",
    tick: "Cocher",
    ends: "Première, dernière ligne",
    send: "Enregistrer, envoyer",
    control: "Ctrl",
  },
  /** The button that leads to whatever staff make every day. */
  create: "Nouveau",
  nouns: {
    todo: "Tâche",
    event: "Événement",
    note: "Note",
  },
  forbidden: {
    needed: "Droit requis",
    address: "Adresse",
  },
  waiting: (count) => `En attente : ${count}`,
  closed: "Pages des clients fermées",
};
