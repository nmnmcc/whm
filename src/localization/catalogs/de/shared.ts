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
    title: "Dienste anderer",
    provider: "Anbieter",
    data: "Daten",
    learnt: {
      visits: "Cookies und besuchte Seiten",
      orders: "Bezahlte Bestellungen ohne Namen",
      person: "Name und E-Mail-Adresse",
    },
    allow: "Erlauben",
    decline: "Ablehnen",
  },
  siteClosing: {
    title: "Wartung",
    start: "Beginn",
    end: "Ende",
    planned: (when) => `Wartung: ${when}`,
    from: (moment) => `Wartung ab ${moment}`,
  },
  common,
  credit,
  denial,
  device,
  document,
  entrance,
  invoice,
  machine: {
    title: "Maschine",
    reinstallQuestion: (name) => `${name} neu installieren`,
    reinstallConsequence: "Löscht alle Daten auf den Datenträgern; die Adresse bleibt",
    sshKey: "SSH-Schlüssel",
  },
  metering,
  network: {
    availability: "Verfügbarkeit in 90 Tagen",
    fine: "Keine Störung",
    on: (state, days) => `${state}: ${days}`,
  },
  objection,
  registry,
  rights: {
    role: "Rolle",
    permissions: "Rechte",
    scope: "Bereich",
    whole: "Alles",
    until: "Zugang bis",
    untilDay: (day) => `bis ${day}`,
    needsSecondStep: "Anmeldung in zwei Schritten erforderlich",
    twoStep: "Anmeldung in zwei Schritten",
    on: "Ein",
    off: "Aus",
    owner: "Inhaberschaft",
    inArea: (area, permissions) => `${area}: ${permissions}`,
  },
  rule,
  statement,
  suspension,
  vocabulary,
};
