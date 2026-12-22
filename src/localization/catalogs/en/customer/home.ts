/** Where everyone begins. */
import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

export const home = {
  welcome: (company: string): string => `Welcome to ${company}`,
  about: (company: string): string => `Order from ${company}, look after what you have, and get help when you need it.`,
  hello: (name: string): string => `Hello, ${name}`,
  /** What a customer should do, and what if there is nothing. */
  waiting: {
    title: "Waiting for you",
    nothing: "There is nothing that you need to do right now.",
    pay: (amount: string): string => `${amount} to pay`,
    overdue: (day: string): string => `Overdue since ${day}`,
    partOverdue: (amount: string, day: string): string => `${amount} of it overdue since ${day}`,
    domains: (n: Count): string =>
      plural(n, {
        one: "A domain ends unless you renew it",
        other: `${n.text} domains end unless you renew them`,
      }),
    until: (day: string): string => `Registered until ${day}`,
    renew: "Renew",
    tickets: (n: Count): string =>
      plural(n, { one: "We have answered your ticket", other: `We have answered ${n.text} tickets` }),
    read: "Read the answer",
    quotes: (n: Count): string =>
      plural(n, { one: "A quote waits for your decision", other: `${n.text} quotes wait for your decision` }),
    consider: "View the quote",
    ended: "Your payment method has expired",
    more: (n: Count): string => `and ${n.text} more`,
  },
  due: (day: string): string => `Due on ${day}`,
  wasDue: (day: string): string => `Was due on ${day}`,
  allQuotes: "All quotes",
  validUntil: (day: string): string => `Valid until ${day}`,
  allServices: "All services",
  noServices: "You have no services yet. You find them in the store.",
  allTickets: "All tickets",
  noTickets: "You have not asked us anything yet.",
  offers: "What we offer",
  allOffers: "All products and prices",
  questions: "Questions?",
  helping: "Many answers are in the help. If yours is not among them, write to us.",
  helpOnly: "Many answers are in the help.",
};
