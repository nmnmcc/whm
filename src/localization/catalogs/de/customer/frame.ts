import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  history: "Verlauf",
  areas: {
    products: "Produkte",
    billing: "Rechnungen",
    support: "Support",
    account: "Konto",
  },
  terms: "Geschäftsbedingungen",
  switchAccount: "Konto wechseln",
  privacy: "Datenschutzerklärung",
  accept: <A>(terms: A, privacy: A | null): ReadonlyArray<A | string> =>
    privacy === null ? [terms, " akzeptieren"] : [terms, " und ", privacy, " akzeptieren"],
  others: {
    title: "Dienste anderer",
    text: (names: string) => `${names}: Cookies und besuchte Seiten`,
    allow: "Erlauben",
    decline: "Ablehnen",
    choose: "Datenschutz-Einstellungen",
  },
  closed: {
    title: "Wartung",
    toOthers: "Für Kunden geschlossen, für das Team offen",
  },
  issues: {
    since: (moment: string): string => `Seit ${moment}`,
    planned: (moment: string): string => `Geplant ab ${moment}`,
    close: (issue: string): string => `Hinweis schließen: ${issue}`,
  },
  unverified: "E-Mail-Adresse nicht bestätigt",
  sendAgain: "Link erneut senden",
  sent: "Link gesendet",
  stopActing: "Zurück zum Kundenkonto",
  acting: (staff: string, customer: string) => `${staff} für ${customer}`,
};
