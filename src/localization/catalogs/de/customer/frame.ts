import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  areas: {
    services: "Dienste",
    domains: "Domains",
    billing: "Abrechnung",
    support: "Support",
    account: "Konto",
  },
  terms: "Geschäftsbedingungen",
  switchAccount: "Konto wechseln",
  privacy: "Datenschutzerklärung",
  others: {
    title: "Dienste anderer Anbieter",
    text: (company: string, names: string) =>
      `${company} möchte auf diesen Seiten ${names} verwenden. Diese Dienste können Cookies speichern und erfahren, welche Seiten Sie besuchen.`,
    allow: "Erlauben",
    decline: "Ablehnen",
    choose: "Datenschutz-Einstellungen",
  },
  closed: {
    title: "Wir sind gleich wieder da",
    text: "Diese Seiten sind wegen Wartung geschlossen. Bitte kommen Sie später wieder.",
    toOthers: "Diese Seite sieht im Moment nur Ihr Team. Die Seiten für die Kundschaft sind geschlossen.",
  },
  issues: {
    since: (moment: string): string => `Seit ${moment}`,
    planned: (moment: string): string => `Geplant ab ${moment}`,
    close: (issue: string): string => `Hinweis schließen: ${issue}`,
  },
  unverified: "Bitte bestätigen Sie Ihre E-Mail-Adresse über den Link, den wir Ihnen geschickt haben.",
  sendAgain: "Link erneut senden",
  sent: "Der Link ist unterwegs.",
  stopActing: "Zurück zum Kundenkonto",
  acting: (staff: string, customer: string) =>
    `${staff} handelt für ${customer}. Alles, was hier geschieht, wird als Handlung des Teams vermerkt.`,
};
