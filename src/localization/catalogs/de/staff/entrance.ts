import type { StaffTexts } from "../../en/staff/index.ts";

export const entrance: StaffTexts["entrance"] = {
  installation: {
    administrator: "Administration",
    company: "Unternehmen",
    pagesIn: "Sprache der Verwaltung",
    vat: "Umsatzsteuer",
    noVat: "Keine",
    setUp: "Einrichten",
    left: (time) => `Link läuft in ${time} ab`,
    expired: "Link abgelaufen",
    unknown: "Link ungültig",
    isDone: "wsctl ist eingerichtet",
    since: "Abgelaufen",
    next: "Neuer Link",
    hourly: "Protokoll des Servers, jede Stunde",
    log: "Protokoll mit Docker",
  },
  joining: {
    madeBy: "Angelegt von",
    role: "Rolle",
    until: "Gültig bis",
    withAuthenticator: "Passwort und Authenticator-App",
    accept: "Annehmen",
  },
};
