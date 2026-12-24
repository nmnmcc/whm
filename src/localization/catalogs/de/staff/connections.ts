import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const connections: StaffTexts["connections"] = {
  type: "Art",
  service: "Dienst",
  kinds: {
    gateway: "Zahlungen",
    registrar: "Domains",
    mail: "E-Mail",
    hook: "Benachrichtigungen",
    signIn: "Anmeldung",
    accessPoint: "E-Rechnungen",
    authority: "Steuern",
  },
  states: { good: "In Ordnung", failing: "Gestört", waits: "Wartet auf Zustimmung", off: "Aus" },
  problems: "Störungen",
  allOff: "Ausgeschaltet",
  find: "Name oder Dienst",
  lastDays: (count) => plural(count, { one: `Letzter Tag`, other: `Letzte ${count.text} Tage` }),
  days: {
    good: (count) => plural(count, { one: `${count.text} Tag ohne Fehler`, other: `${count.text} Tage ohne Fehler` }),
    failed: (count) => plural(count, { one: `${count.text} Tag mit Fehlern`, other: `${count.text} Tage mit Fehlern` }),
    unused: (count) =>
      plural(count, { one: `${count.text} Tag ohne Nutzung`, other: `${count.text} Tage ohne Nutzung` }),
  },
  succeededAt: "Letzter Erfolg",
  test: "Testen",
  testAll: "Alle testen",
  works: (name) => `${name} funktioniert`,
  fails: (name) => `${name} funktioniert nicht`,
  sent: "Test gesendet",
  untried: (name) => `Kein Test für ${name} möglich`,
  tested: (count) =>
    plural(count, { one: `${count.text} Verbindung getestet`, other: `${count.text} Verbindungen getestet` }),
  none: "Keine Verbindungen",
  credentials: "Erforderlich",
  mailAccess: "Passwort, API-Schlüssel oder Zustimmung",
  address: "Adresse",
  existing: "Verbunden",
  add: "Einrichten",
};
