import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  welcome: (company: string): string => `Willkommen bei ${company}`,
  about: (company: string): string =>
    `Bestellen Sie bei ${company}, verwalten Sie Ihre Dienste und holen Sie sich Hilfe, wenn Sie welche brauchen.`,
  hello: (name: string): string => `Guten Tag, ${name}`,
  issues: "Störungen und Wartung",
  unpaid: "Zu bezahlen",
  allInvoices: "Alle Rechnungen",
  allPaid: "Alles ist bezahlt.",
  due: (day: string): string => `Fällig am ${day}`,
  wasDue: (day: string): string => `War am ${day} fällig`,
  quotes: "Angebote für Sie",
  allQuotes: "Alle Angebote",
  validUntil: (day: string): string => `Gültig bis ${day}`,
  ending: "Domains, die bald ablaufen",
  allDomains: "Alle Domains",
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
