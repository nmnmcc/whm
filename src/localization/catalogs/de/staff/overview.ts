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
    permissions: "Anfragen von Rechten",
    assign: "Zuweisen",
    plan: "Fälligkeit ändern",
    planHint: "Ohne Datum: eigene Fälligkeit je Vorgang",
    finish: "Als erledigt markieren",
    finished: "Erledigt",
    look: { label: "Ansicht", list: "Liste", beside: "Liste mit Vorschau" },
    open: "Öffnen",
    back: "Alles Wartende",
    gone: "Wartet nicht mehr",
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
  newRelease: {
    title: (version: string) => `wsctl ${version} verfügbar`,
    about: (running: string, day: string) => `Erschienen am ${day}; installiert: ${running}`,
    whatIsNew: "Neuerungen",
  },
};
