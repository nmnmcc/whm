import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Geld",
    customers: "Kundschaft und Verkauf",
    operations: "Betrieb",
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
