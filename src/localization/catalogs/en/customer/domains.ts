/** The domains of a customer. */
import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

export const domains = {
  list: {
    domain: "Domain",
    status: "Status",
    expires: "Registered until",
    renewal: "Renewal",
    automatic: "Automatic",
    ends: "Ends",
    price: "Price",
    find: "Find a domain",
    empty: "You have no domains yet.",
    all: "Tick all",
    renew: "Put into the cart",
    renewed: "The ticked domains that can be renewed today are in your cart.",
    unrenewable: (names: string) => `Not renewable today: ${names}`,
  },
  years: (n: Count) => plural(n, { one: `${n.text} year`, other: `${n.text} years` }),
  domain: {
    pending: "This domain is not registered yet. We do that as soon as its order is paid and checked.",
    pendingRegistration: "The registry is working on this registration. It can take several days.",
    pendingTransfer: "The transfer to us is under way. It can take several days.",
    grace: "This domain has expired and can still be renewed. Do so soon to keep it.",
    redemption:
      "This domain has expired, and the registry will soon delete it. It can still be had back, for a fee beside the renewal.",
    expired: "This domain has expired. Write to us if you want it back.",
    toOrder: "Go to the order",
    toInvoices: "Show unpaid invoices",
    since: "With us since",
    order: "Order",
  },
  renewal: {
    title: "Renewal",
    isOn: (day: string, years: string, amount: string) =>
      `The domain is renewed by itself: ${amount} for ${years}, due on ${day}.`,
    premium: "The registry asks more for this name than for others. It is renewed year by year at a price of its own.",
    isOff: "The domain is not renewed. When its time is over, someone else can register it.",
    turnOn: "Renew automatically",
    turnOff: "Do not renew",
    question: (name: string) => `Let ${name} expire?`,
    consequence:
      "Websites and mail under this name stop working when its time is over, and someone else can register it.",
  },
  renewals: {
    now: "Renew now",
    hint: "Pay for your domains ahead, for as many years as you like and at today’s prices. Their extras are renewed with them.",
    term: "For how long",
    none: "You have no domains to renew.",
    until: (day: string) => `Renewal until ${day}`,
    from: (day: string) => `Possible from ${day}`,
    withFee: (fee: string) => `In this price is a fee of ${fee}, as the domain has expired.`,
    more: "These are the domains that expire first. You find the others by their names.",
  },
  extras: {
    title: "Extras",
    extra: "Extra",
    available: "Available for this domain",
    yearly: "Price per year",
    dueNow: "Due now",
    endsOn: (day: string) => `Ends on ${day}`,
    question: (name: string) => `Add “${name}”?`,
    consequence: (amount: string) => `You get an invoice for ${amount}. It is switched on once that is paid.`,
    free: "It is switched on at once, and you pay nothing now.",
    end: "Cancel",
    endQuestion: (name: string) => `Cancel “${name}”?`,
    endConsequence: {
      idProtection: "Then your name and address can be seen in the public directory.",
      records: "The records stay as they are, but you cannot change them any more.",
      forwards: "Mail to the addresses of this domain is then not forwarded any more.",
    },
  },
  nameservers: {
    title: "Name servers",
    names: "Host names, one per line",
    hint: "At least two. It can take a day until a change reaches everyone.",
  },
  moving: {
    title: "Moving to another provider",
    locked: "The domain is locked, so nobody can take it away. Unlock it before you move it.",
    unlocked: "The domain is not locked. Whoever has its transfer code can move it.",
    lock: "Lock",
    unlock: "Unlock",
    unlockQuestion: (name: string) => `Unlock ${name}?`,
    unlockConsequence: "Whoever has the transfer code can then move the domain. Lock it again if you stay.",
    code: "Transfer code",
    codeHint: "The new provider asks for it. Give it to nobody else.",
    showCode: "Show the transfer code",
    mailed: (email: string) => `The registrar sends the code to ${email}.`,
  },
  registrant: {
    title: "Registrant",
    hint: "The registry knows the domain under these details. Write to us to change them.",
  },
  registry: {
    unknown: "The registrar does not answer at the moment. What you see here are our own records.",
  },
};
