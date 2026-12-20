import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Geld",
    customers: "Kundschaft und Verkauf",
    operations: "Betrieb",
    logs: "Protokolle",
  },
  logs: {
    Health: "Was Aufmerksamkeit braucht, und worauf wsctl läuft.",
    DailyWork: "Was die täglichen Arbeiten an jedem Tag erledigt haben, und ob sie pünktlich liefen.",
    Activities: "Wer wann was getan hat.",
    ModuleCalls: "Was mit Panels, Registraren und Zahlungsanbietern ausgetauscht wurde.",
    Mails: "Jede versendete E-Mail und ob sie angekommen ist.",
    IncomingMails: "Jede eingegangene E-Mail und was daraus geworden ist.",
    Failures: "Aufgaben, die fehlgeschlagen sind und auf jemanden warten.",
  },
  find: "Bericht suchen",
  from: "Von",
  until: "Bis",
  present: (value: string) => `Stand: ${value}`,
  download: "Als Tabelle herunterladen (CSV)",
  incomplete: (value: string) => `Nur die ersten ${value} Zeilen werden angezeigt. Die Datei enthält alle.`,
  chart: {
    net: (value: string) => `Nettoeinnahmen pro Monat in ${value}`,
    newCustomers: "Neue Kundenkonten pro Monat",
    orders: "Bestellungen pro Monat",
  },
};
