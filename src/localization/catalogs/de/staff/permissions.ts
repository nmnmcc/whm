import type { StaffTexts } from "../../en/staff/index.ts";

export const permissions: StaffTexts["permissions"] = {
  everything: "Alles, jetzt und in Zukunft",
  nothing: "Noch nichts",
  areas: {
    customers: "Kundenkonten",
    orders: "Bestellungen",
    billing: "Abrechnung",
    services: "Dienste und Domains",
    support: "Support",
    catalog: "Katalog",
    content: "Inhalte",
    reports: "Berichte",
    settings: "Einstellungen",
    admins: "Administrationskonten",
    logs: "Protokolle",
  },
  verbs: {
    look: "Sehen",
    change: "Ändern",
    delete: "Löschen",
  },
  special: {
    "customers.close": "Konten schließen",
    "customers.access": "Bestimmen, wer sich anmelden kann und wer E-Mails bekommt",
    "customers.act": "Im Konto einer Kundin oder eines Kunden handeln",
    "billing.refunds": "Zahlungen erstatten",
    "billing.disputes": "Streitfälle einsehen",
    "billing.disputes.answer": "Streitfälle mit Nachweisen beantworten",
    "billing.disputes.close": "Streitfälle aufgeben",
    "billing.balances": "Guthaben bei Zahlungsanbietern einsehen",
    "services.passwords": "Passwörter und Transfercodes sehen und setzen, sich in Panels anmelden",
    "services.commands": "Panels und Registrare etwas ausführen lassen",
  },
  granted: (area: string, what: string) => `${area}: ${what}`,
};
