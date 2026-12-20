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
  unverified: "Bitte bestätigen Sie Ihre E-Mail-Adresse über den Link, den wir Ihnen geschickt haben.",
  sendAgain: "Link erneut senden",
  sent: "Der Link ist unterwegs.",
  stopActing: "Zurück zum Kundenkonto",
  acting: (staff: string, customer: string) =>
    `${staff} handelt für ${customer}. Alles, was hier geschieht, wird als Handlung des Teams vermerkt.`,
};
