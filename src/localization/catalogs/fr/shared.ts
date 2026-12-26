/** What the pages for customers and those for staff have in common. */
import type { SharedMessages } from "../../Messages.ts";
import { common } from "./common.ts";
import { document } from "./document.ts";
import { entrance } from "./entrance.ts";
import { metering } from "./metering.ts";
import { activity, credit, device, invoice, objection, suspension } from "./records.ts";
import { registry } from "./registry.ts";
import { denial, rule } from "./rules.ts";
import { statement } from "./statement.ts";
import { vocabulary } from "./vocabulary.ts";

export const shared: SharedMessages = {
  activity,
  others: {
    title: "Services tiers",
    provider: "Fournisseur",
    data: "Données",
    learnt: {
      visits: "Cookies et pages consultées",
      orders: "Commandes payées, sans nom",
      person: "Nom et adresse e-mail",
    },
    allow: "Autoriser",
    decline: "Refuser",
  },
  siteClosing: {
    title: "Maintenance",
    start: "Début",
    end: "Fin",
    planned: (when) => `Maintenance : ${when}`,
    from: (moment) => `Maintenance à partir du ${moment}`,
  },
  common,
  credit,
  denial,
  device,
  document,
  entrance,
  invoice,
  machine: {
    title: "Machine",
    reinstallQuestion: (name) => `Réinstaller ${name}`,
    reinstallConsequence: "Efface toutes les données des disques ; l’adresse est conservée",
    sshKey: "Clé SSH",
  },
  metering,
  network: {
    availability: "Disponibilité sur 90 jours",
    fine: "Aucune panne",
    on: (state, days) => `${state} : ${days}`,
  },
  objection,
  registry,
  rights: {
    role: "Rôle",
    permissions: "Droits",
    scope: "Périmètre",
    whole: "Tout",
    until: "Accès jusqu’au",
    untilDay: (day) => `jusqu’au ${day}`,
    needsSecondStep: "Connexion en deux étapes obligatoire",
    twoStep: "Connexion en deux étapes",
    on: "Oui",
    off: "Non",
    owner: "Titulaire",
    inArea: (area, permissions) => `${area} : ${permissions}`,
  },
  rule,
  statement,
  suspension,
  vocabulary,
};
