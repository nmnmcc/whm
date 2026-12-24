import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const connections: StaffTexts["connections"] = {
  type: "Type",
  service: "Service",
  kinds: {
    gateway: "Paiements",
    registrar: "Domaines",
    mail: "E-mail",
    hook: "Notifications",
    signIn: "Connexion",
    accessPoint: "Factures électroniques",
    authority: "Taxes",
  },
  states: { good: "Fonctionne", failing: "En échec", waits: "En attente d’autorisation", off: "Désactivée" },
  problems: "Problèmes",
  allOff: "Désactivées",
  find: "Nom ou service",
  lastDays: (count) =>
    plural(count, { one: `Dernier jour`, many: `${count.text} derniers jours`, other: `${count.text} derniers jours` }),
  days: {
    good: (count) =>
      plural(count, {
        one: `${count.text} jour sans échec`,
        many: `${count.text} jours sans échec`,
        other: `${count.text} jours sans échec`,
      }),
    failed: (count) =>
      plural(count, {
        one: `${count.text} jour avec échecs`,
        many: `${count.text} jours avec échecs`,
        other: `${count.text} jours avec échecs`,
      }),
    unused: (count) =>
      plural(count, {
        one: `${count.text} jour sans utilisation`,
        many: `${count.text} jours sans utilisation`,
        other: `${count.text} jours sans utilisation`,
      }),
  },
  succeededAt: "Dernier succès",
  test: "Tester",
  testAll: "Tout tester",
  works: (name) => `${name} fonctionne`,
  fails: (name) => `${name} ne fonctionne pas`,
  sent: "Test envoyé",
  untried: (name) => `Aucun test possible pour ${name}`,
  tested: (count) =>
    plural(count, {
      one: `${count.text} connexion testée`,
      many: `${count.text} connexions testées`,
      other: `${count.text} connexions testées`,
    }),
  none: "Aucune connexion",
  credentials: "Requis",
  mailAccess: "Mot de passe, clé d’API ou autorisation",
  address: "Adresse",
  existing: "Connectés",
  add: "Configurer",
};
