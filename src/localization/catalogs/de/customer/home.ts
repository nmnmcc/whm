import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("de");

export const home: CustomerTexts["home"] = {
  about: (company: string): string => `Produkte und Support von ${company}`,
  waiting: {
    title: "Offenes",
    pay: (amount: string): string => `${amount} zu zahlen`,
    overdue: (day: string): string => `Überfällig seit ${day}`,
    partOverdue: (amount: string, day: string): string => `Davon ${amount} überfällig seit ${day}`,
    domains: (n: Count): string =>
      plural(n, { one: `${n.text} Domain läuft ab`, other: `${n.text} Domains laufen ab` }),
    until: (day: string): string => `Registriert bis ${day}`,
    renew: "Verlängern",
    tickets: (n: Count): string =>
      plural(n, { one: `${n.text} Anfrage beantwortet`, other: `${n.text} Anfragen beantwortet` }),
    read: "Lesen",
    quotes: (n: Count): string => plural(n, { one: `${n.text} Angebot offen`, other: `${n.text} Angebote offen` }),
    consider: "Lesen",
    ended: "Zahlungsmittel abgelaufen",
    more: (n: Count): string => `und noch ${n.text}`,
  },
  due: (day: string): string => `Fällig am ${day}`,
  wasDue: (day: string): string => `War am ${day} fällig`,
  allQuotes: "Alle Angebote",
  validUntil: (day: string): string => `Gültig bis ${day}`,
  allServices: "Alle Dienste",
  allTickets: "Alle Anfragen",
  offers: "Produkte",
  allOffers: "Alle",
};
