import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const overview: StaffTexts["overview"] = {
  quiet: "Rien en attente",
  queue: {
    kind: "Type",
    subject: "Élément",
    since: "En attente depuis",
    search: "Numéro, client ou domaine",
    today: "Jusqu’à aujourd’hui",
    week: "Sous 7 jours",
    everyone: "Tout le monde",
    customers: (count) =>
      plural(count, {
        one: `${count.text} client`,
        many: `${count.text} de clients`,
        other: `${count.text} clients`,
      }),
    byCustomer: "Factures en retard par client",
    byOrder: "Vérifier les commandes une à une",
    assign: "Attribuer",
    plan: "Modifier l’échéance",
    planHint: "Sans date : échéance propre à chaque élément",
    finish: "Marquer comme fait",
    finished: "Fait",
    look: { label: "Affichage", list: "Liste", beside: "Liste avec aperçu" },
    open: "Ouvrir",
    back: "Tout ce qui est en attente",
    gone: "N’est plus en attente",
    action: "Action",
    time: "Heure",
  },
  notices: {
    title: "Notifications",
    none: "Aucune notification",
    mentions: "Mentions",
    watched: "Suivi",
    system: "Système",
    unread: "Non lue",
    numbered: (kind, number) => `${kind} ${number}`,
    said: (who, what) => `${who} : ${what}`,
    dailyWork: (day) => `Tâches quotidiennes, ${day}`,
    settings: "Paramètres des notifications",
    watch: "Suivre",
    unwatch: "Ne plus suivre",
  },
  online: {
    staff: "Équipe en ligne",
    customers: "Clients en ligne",
    nobody: "Aucun client ces 15 dernières minutes",
    seen: "Dernière présence",
  },
  income: "Revenus",
  today: "Aujourd’hui",
  month: "Ce mois-ci",
  year: "Cette année",
  compared: "Par rapport à hier, au mois et à l’an derniers, jusqu’au même moment",
  trend: "Commandes et revenus",
  steps: {
    day: "Jours",
    month: "Mois",
    year: "Années",
  },
  ordersPer: {
    day: "Commandes par jour",
    month: "Commandes par mois",
    year: "Commandes par an",
  },
  incomePer: {
    day: (c) => `Revenus par jour en ${c}`,
    month: (c) => `Revenus par mois en ${c}`,
    year: (c) => `Revenus par an en ${c}`,
  },
  undrawn: "Aucune donnée",
  newRelease: {
    title: (version: string) => `wsctl ${version} disponible`,
    about: (running: string, day: string) => `Publié le ${day} ; installé : ${running}`,
    whatIsNew: "Nouveautés",
  },
};
