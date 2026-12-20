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
    role: "Diagramm",
    legend: "Was gezeigt wird",
    inCurrency: (what: string, currency: string) => `${what} (${currency})`,
    largest: (value: string) => `Die ${value} größten. Alle stehen in der Tabelle.`,
  },
  span: "Zeitraum",
  spans: {
    this_month: "Dieser Monat",
    last_month: "Letzter Monat",
    this_quarter: "Dieses Quartal",
    this_year: "Dieses Jahr",
    twelve_months: "Letzte 12 Monate",
  },
  byDays: "Tage wählen",
  empty: "In dieser Zeit ist nichts geschehen.",
  change: {
    against: (period: string) => `verglichen mit ${period}`,
    more: (share: string) => `${share} mehr`,
    less: (share: string) => `${share} weniger`,
    same: "Wie zuvor",
    fromNothing: "Vorher nichts",
  },
};
