import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  consequences: {
    mails: "E-Mails",
    suspension: (service: string) => `Sperrung von ${service}`,
    never: "Keine Sperrung",
  },
  related: "Zugehörig",
  areas: {
    overview: "Arbeitsbereich",
    customers: "Kundschaft",
    sales: "Vertrieb",
    billing: "Abrechnung",
    support: "Support",
    catalog: "Produkte",
    operations: "Betrieb",
    reports: "Berichte",
    setup: "Einstellungen",
  },
  groups: {
    notes: "Notizen",
    mailing: "Rundschreiben",
    changes: "Änderungen und Kündigungen",
    payments: "Zahlungen",
    balances: "Guthaben und Korrekturen",
    files: "Dateien",
    extras: "Optionen und Zusatzleistungen",
    health: "Zustand",
    work: "Automatische Aufgaben",
    records: "Protokolle",
  },
  keys: {
    title: "Tastenkürzel",
    list: "Listen",
    everywhere: "Überall",
    jumps: "Springen",
    next: "Nächste Zeile",
    previous: "Vorige Zeile",
    open: "Öffnen",
    tick: "Auswählen",
    ends: "Erste, letzte Zeile",
    send: "Speichern, senden",
    control: "Strg",
  },
  /** The button that leads to whatever staff make every day. */
  create: "Neu",
  nouns: {
    todo: "Aufgabe",
    event: "Termin",
    note: "Notiz",
  },
  forbidden: {
    needed: "Nötige Berechtigung",
    address: "Adresse",
  },
  waiting: (count) => `Wartend: ${count}`,
  closed: "Seiten für die Kundschaft geschlossen",
};
