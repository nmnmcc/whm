import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Geld",
    customers: "Kundschaft und Verkauf",
    operations: "Betrieb",
    logs: "Protokolle",
    files: "Dateien",
  },
  logs: {
    Activities: "Wer wann was getan hat.",
    ModuleCalls: "Was mit Panels, Registraren und Zahlungsanbietern ausgetauscht wurde.",
    Mails: "Jede versendete E-Mail und ob sie angekommen ist.",
    IncomingMails: "Jede eingegangene E-Mail und was daraus geworden ist.",
    Failures: "Aufgaben, die fehlgeschlagen sind und auf jemanden warten.",
  },
  find: "Bericht suchen",
  books: {
    about:
      "Die Buchungen der gewählten Tage für Ihre Buchhaltung: als Journal, das Buchhaltungsprogramme lesen, und als Buchungsstapel für DATEV.",
    notSetUp: "Auf welches Konto jede Art von Geld gebucht wird, ist noch nicht festgelegt.",
    setUp: "Konten festlegen",
    journal: "Journal (CSV)",
    datev: "DATEV (CSV)",
    datevNotSetUp: "Für eine DATEV-Datei geben Sie an derselben Stelle Berater- und Mandantennummer ein.",
    datevTwoYears: "Eine DATEV-Datei enthält die Tage eines Wirtschaftsjahres. Wählen Sie Tage innerhalb eines Jahres.",
    left: "Die DATEV-Datei enthält nur, was in Euro gebucht ist, und keine Rechnung mit zwei Steuern. Das Journal enthält alles.",
  },
  exports: {
    about:
      "Ihre Kunden, Domains, Rechnungen, Dienste oder Zahlungen als Tabelle für eine Tabellenkalkulation, mit den Spalten und Filtern, die Sie wählen.",
    empty: "Stellen Sie eine Tabelle mit dem zusammen, was Sie brauchen, und laden Sie sie jederzeit neu herunter.",
    kind: "Was sie auflistet",
    kinds: {
      customers: "Kunden",
      domains: "Domains",
      invoices: "Rechnungen",
      services: "Dienste",
      transactions: "Zahlungen und Erstattungen",
    },
    columns: "Spalten",
    columnsHint: "Die Datei enthält sie in der Reihenfolge, in der sie hier stehen.",
    filters: "Filter",
    filtersHint: (most: string) =>
      `Die Datei enthält nur die Zeilen, die jeden Filter erfüllen. Es können bis zu ${most} sein.`,
    add: "Filter hinzufügen",
    column: "Spalte",
    test: "Bedingung",
    tests: {
      contains: "enthält",
      is: "ist",
      atLeast: "mindestens",
      atMost: "höchstens",
      from: "am oder nach dem",
      until: "am oder vor dem",
    },
    value: "Wert",
    amountHint: "In der Währung der jeweiligen Zeile.",
    download: "Herunterladen (CSV)",
  },
  present: (value: string) => `Stand: ${value}`,
  download: "Als Tabelle herunterladen (CSV)",
  incomplete: (value: string) => `Nur die ersten ${value} Zeilen werden angezeigt. Die Datei enthält alle.`,
  chart: {
    role: "Diagramm",
    legend: "Was gezeigt wird",
    inCurrency: (what: string, currency: string) => `${what} (${currency})`,
    largest: (value: string) => `Die ${value} größten. Alle stehen in der Tabelle.`,
  },
  empty: "In dieser Zeit ist nichts geschehen.",
  change: {
    against: (period: string) => `verglichen mit ${period}`,
    more: (share: string) => `${share} mehr`,
    less: (share: string) => `${share} weniger`,
    same: "Wie zuvor",
    fromNothing: "Vorher nichts",
  },
};
