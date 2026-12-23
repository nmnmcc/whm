/** Where everyone begins. */
import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

export const home = {
  about: (company: string): string => `Products and support of ${company}`,
  /** What a customer should do, and what if there is nothing. */
  waiting: {
    title: "Open items",
    pay: (amount: string): string => `${amount} to pay`,
    overdue: (day: string): string => `Overdue since ${day}`,
    partOverdue: (amount: string, day: string): string => `${amount} of it overdue since ${day}`,
    domains: (n: Count): string => plural(n, { one: `${n.text} domain expiring`, other: `${n.text} domains expiring` }),
    until: (day: string): string => `Registered until ${day}`,
    renew: "Renew",
    tickets: (n: Count): string => plural(n, { one: `${n.text} ticket answered`, other: `${n.text} tickets answered` }),
    read: "Read",
    quotes: (n: Count): string => plural(n, { one: `${n.text} quote open`, other: `${n.text} quotes open` }),
    consider: "Read",
    ended: "Payment method expired",
    more: (n: Count): string => `and ${n.text} more`,
  },
  due: (day: string): string => `Due on ${day}`,
  wasDue: (day: string): string => `Was due on ${day}`,
  allQuotes: "All quotes",
  validUntil: (day: string): string => `Valid until ${day}`,
  allServices: "All services",
  allTickets: "All tickets",
  offers: "Products",
  allOffers: "All",
};
