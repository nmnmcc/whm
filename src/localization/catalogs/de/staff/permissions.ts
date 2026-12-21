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
    projects: "Projekte",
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
    "services.passwords": "Passwörter und Transfercodes sehen und setzen, sich in Panels anmelden",
    "services.commands": "Panels und Registrare etwas ausführen lassen",
    "projects.all": "Alle Projekte, nicht nur die eigenen",
    "projects.create": "Projekte anlegen",
    "projects.edit": "Projekte, ihre Verknüpfungen und die Zeit anderer bearbeiten",
    "projects.bill": "Arbeitszeit abrechnen",
    "settings.panels": "Anmeldung an den Panels der Server",
  },
  granted: (area: string, what: string) => `${area}: ${what}`,
};
