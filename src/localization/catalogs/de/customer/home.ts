import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("de");

export const home: CustomerTexts["home"] = {
  welcome: (company: string): string => `Willkommen bei ${company}`,
  about: (company: string): string =>
    `Bestellen Sie bei ${company}, verwalten Sie Ihre Dienste und holen Sie sich Hilfe, wenn Sie welche brauchen.`,
  hello: (name: string): string => `Guten Tag, ${name}`,
  waiting: {
    title: "Das wartet auf Sie",
    nothing: "Im Moment ist für Sie nichts zu tun.",
    pay: (amount: string): string => `${amount} zu bezahlen`,
    overdue: (day: string): string => `Überfällig seit dem ${day}`,
    partOverdue: (amount: string, day: string): string => `Davon ${amount} überfällig seit dem ${day}`,
    domains: (n: Count): string =>
      plural(n, {
        one: "Eine Domain endet, wenn Sie sie nicht verlängern",
        other: `${n.text} Domains enden, wenn Sie sie nicht verlängern`,
      }),
    until: (day: string): string => `Registriert bis ${day}`,
    renew: "Verlängern",
    tickets: (n: Count): string =>
      plural(n, {
        one: "Wir haben auf Ihre Anfrage geantwortet",
        other: `Wir haben auf ${n.text} Anfragen geantwortet`,
      }),
    read: "Antwort lesen",
    quotes: (n: Count): string =>
      plural(n, {
        one: "Ein Angebot wartet auf Ihre Entscheidung",
        other: `${n.text} Angebote warten auf Ihre Entscheidung`,
      }),
    consider: "Angebot ansehen",
    ended: "Ihr Zahlungsmittel ist abgelaufen",
    more: (n: Count): string => `und noch ${n.text}`,
  },
  due: (day: string): string => `Fällig am ${day}`,
  wasDue: (day: string): string => `War am ${day} fällig`,
  allQuotes: "Alle Angebote",
  validUntil: (day: string): string => `Gültig bis ${day}`,
  allServices: "Alle Dienste",
  noServices: "Sie haben noch keine Dienste. Im Shop finden Sie welche.",
  allTickets: "Alle Anfragen",
  noTickets: "Sie haben uns noch nichts gefragt.",
  offers: "Was wir anbieten",
  allOffers: "Alle Produkte und Preise",
  questions: "Fragen?",
  helping: "Viele Antworten stehen in der Hilfe. Wenn Ihre nicht dabei ist, schreiben Sie uns.",
  helpOnly: "Viele Antworten stehen in der Hilfe.",
};
