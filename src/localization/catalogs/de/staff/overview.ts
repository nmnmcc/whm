import type { StaffTexts } from "../../en/staff/index.ts";

export const overview: StaffTexts["overview"] = {
  waiting: "Zu erledigen",
  quiet: "Es gibt nichts zu tun. Genießen Sie die Ruhe.",
  orders: "Bestellungen zu prüfen",
  tickets: "Anfragen zu beantworten",
  cancellations: "Kündigungen",
  services: "Dienste noch nicht eingerichtet",
  failures: "Fehlgeschlagene Aufgaben",
  invoices: "Überfällige Rechnungen",
  running: "Was läuft",
  activeServices: "Aktive Dienste",
  activeDomains: "Aktive Domains",
  activeCustomers: "Aktive Kundenkonten",
  income: "Einnahmen",
  today: "Heute",
  month: "Dieser Monat",
  newRelease: {
    title: (version: string) => `wsctl ${version} ist erschienen`,
    about: (running: string, day: string) =>
      `Erschienen am ${day}. Diese Installation läuft mit ${running}. Aktualisiert wird sie von denen, die sie betreiben, wie es das (englische) Handbuch unter „Updates“ beschreibt.`,
    whatIsNew: "Was ist neu",
  },
};
