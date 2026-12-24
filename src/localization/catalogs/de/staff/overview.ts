import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const overview: StaffTexts["overview"] = {
  quiet: "Nichts zu erledigen",
  queue: {
    kind: "Art",
    subject: "Vorgang",
    since: "Wartet seit",
    search: "Nummer, Kundenkonto oder Domain",
    today: "Bis heute",
    week: "Innerhalb von 7 Tagen",
    everyone: "Alle",
    customers: (count) => plural(count, { one: `${count.text} Kundenkonto`, other: `${count.text} Kundenkonten` }),
    byCustomer: "Überfällige Rechnungen nach Kundenkonto",
    byOrder: "Bestellungen nacheinander prüfen",
    assign: "Zuweisen",
    plan: "Fälligkeit ändern",
    planHint: "Ohne Datum: eigene Fälligkeit je Vorgang",
    finish: "Als erledigt markieren",
    finished: "Erledigt",
    action: "Aktion",
    time: "Zeit",
  },
  notices: {
    title: "Benachrichtigungen",
    none: "Keine Benachrichtigungen",
    mentions: "Erwähnungen",
    watched: "Beobachtet",
    system: "System",
    unread: "Ungelesen",
    numbered: (kind, number) => `${kind} ${number}`,
    said: (who, what) => `${who}: ${what}`,
    dailyWork: (day) => `Tägliche Arbeiten, ${day}`,
    settings: "Benachrichtigungen einstellen",
    watch: "Beobachten",
    unwatch: "Nicht mehr beobachten",
  },
  online: {
    staff: "Team online",
    customers: "Kundschaft online",
    nobody: "Niemand in den letzten 15 Minuten",
    seen: "Zuletzt da",
  },
  income: "Einnahmen",
  today: "Heute",
  month: "Dieser Monat",
  year: "Dieses Jahr",
  compared: "Gegenüber gestern, letztem Monat und letztem Jahr bis zum selben Zeitpunkt",
  trend: "Bestellungen und Einnahmen",
  steps: {
    day: "Tage",
    month: "Monate",
    year: "Jahre",
  },
  ordersPer: {
    day: "Bestellungen pro Tag",
    month: "Bestellungen pro Monat",
    year: "Bestellungen pro Jahr",
  },
  incomePer: {
    day: (c) => `Einnahmen pro Tag in ${c}`,
    month: (c) => `Einnahmen pro Monat in ${c}`,
    year: (c) => `Einnahmen pro Jahr in ${c}`,
  },
  undrawn: "Keine Daten",
  newRelease: {
    title: (version: string) => `wsctl ${version} verfügbar`,
    about: (running: string, day: string) => `Erschienen am ${day}; installiert: ${running}`,
    whatIsNew: "Neuerungen",
  },
};
