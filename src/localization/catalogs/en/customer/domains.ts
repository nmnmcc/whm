/** The domains of a customer. */
import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

export const domains = {
  list: {
    status: "Status",
    expires: "Registered until",
    find: "Find domain",
  },
  years: (n: Count) => plural(n, { one: `${n.text} year`, other: `${n.text} years` }),
  domain: {
    pending: "Waiting for payment and check",
    pendingRegistration: "Registration under way, up to several days",
    pendingTransfer: "Transfer under way, up to several days",
    grace: "Expired, still renewable",
    redemption: "Expired, deletion soon; renewable with a fee",
    expired: "Expired",
    toOrder: "Order",
    toInvoices: "Unpaid invoices",
    since: "Start",
    order: "Order",
  },
  renewal: {
    title: "Renewal",
    isOn: (day: string, years: string, amount: string) => `${day}: ${amount} for ${years}`,
    premium: "Premium name, yearly at its own price",
    isOff: "Off",
    from: (day: string) => `Renewable from ${day}`,
    turnOn: "Renew automatically",
    turnOff: "End automatic renewal",
    question: (name: string) => `Let ${name} expire`,
    consequence: "Websites and mail stop at the end; the name becomes free",
  },
  renewals: {
    term: "Term",
    until: (day: string) => `Until ${day}`,
    withFee: (fee: string) => `Including a late fee of ${fee}`,
  },
  extras: {
    title: "Extras",
    extra: "Extra",
    available: "Available",
    yearly: "Price per year",
    dueNow: "Due now",
    endsOn: (day: string) => `Ends on ${day}`,
    question: (name: string) => `Add ${name}`,
    consequence: (amount: string) => `Invoice for ${amount}; on after payment`,
    free: "On at once, nothing to pay",
    end: "Cancel",
    endQuestion: (name: string) => `Cancel ${name}`,
    endConsequence: {
      idProtection: "Name and address become public",
      records: "Records stay but cannot be changed",
      forwards: "Forwarding stops",
    },
  },
  nameservers: {
    title: "Name servers",
    change: "Edit name servers",
    unknown: "Unknown",
    ours: "Use the standard ones",
    names: "Host names",
    hint: "One per line, at least two",
  },
  moving: {
    title: "Transfer to another provider",
    locked: "Locked",
    unlocked: "Not locked",
    lock: "Lock",
    unlock: "Unlock",
    unlockQuestion: (name: string) => `Unlock ${name}`,
    unlockConsequence: "Can be moved with the transfer code",
    code: "Transfer code",
    showCode: "Show",
    mailed: (email: string) => `Sent by the registrar to ${email}`,
  },
  registrant: {
    title: "Registrant",
  },
  registry: {
    unknown: "Registrar does not answer; own records shown",
  },
};
