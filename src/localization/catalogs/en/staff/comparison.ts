import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

/** The accounts of a server beside the services here. */
export const comparison = {
  /** The way there from the page of a server. */
  open: "Compare accounts",
  views: "Accounts and services",
  agree: (count: Count) =>
    plural(count, {
      one: `${count.text} account agrees with its service.`,
      other: `${count.text} accounts agree with their services.`,
    }),
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} account of a reseller is left out, as its customer is the reseller’s.`,
      other: `${count.text} accounts of resellers are left out, as their customers are the resellers’.`,
    }),
  account: "Account",
  username: "User name",
  customer: "Customer",
  state: "State",
  stray: {
    tab: "Only on the server",
    intro:
      "No service here has these accounts. Those that you choose become services of the customer with the same e-mail address, or of a new one. An account without an e-mail address stands for postmaster at its domain.",
    accounts: "Accounts to take over",
    plan: (name: string) => `Plan “${name}”`,
    noPlan: "Without a plan",
    all: (count: Count) => plural(count, { one: "The account", other: `All ${count.text} accounts` }),
    product: "Product",
    newProduct: "A new product",
    newProductHint: "It is named after the plan, and the store does not show it.",
    cycle: "Billing cycle",
    price: "Price",
    email: "E-mail address",
    newCustomer: "New",
    nobody: "Nobody: no address or domain",
    since: "Since",
    billing: "Customers and billing",
    group: "Group of new products",
    newGroup: (server: string) => `A new group “${server}”`,
    due: "Paid until",
    anniversary: "The day it was made",
    anniversaryHint: "In its cycle, the first such day after today.",
    oneDay: "One day for all",
    dueOn: "Day",
    invites: "Send new customers a link to choose a password",
    invitesHint: "Otherwise you can send it later from the page of a customer.",
    submit: "Take over",
    taken: (count: Count) =>
      plural(count, {
        one: `${count.text} account is a service now.`,
        other: `${count.text} accounts are services now.`,
      }),
    left: "Not taken over",
    why: "Why",
    empty: "Every account of the server has a service here.",
  },
  lost: {
    tab: "Only here",
    intro:
      "The server has no account for these services. Ending them asks nothing of the server, and they are no longer billed.",
    services: "Services to end",
    all: (count: Count) => plural(count, { one: "The service", other: `All ${count.text} services` }),
    service: "Service",
    submit: "End services",
    ended: "The services have ended.",
    empty: "Every service here has its account on the server.",
  },
  different: {
    tab: "Different",
    intro:
      "These accounts say something else than their services. What you choose, the services take over from the server.",
    service: "Service",
    differences: "Here and on the server",
    kinds: {
      Domain: "Domain",
      Username: "User name",
      Address: "IP address",
      Plan: "Plan",
      Status: "State",
      Since: "Since",
    },
    change: (kind: string, here: string, there: string) => `${kind}: ${here} → ${there}`,
    none: "none",
    noProduct: "No product has this plan.",
    submit: "Take over from the server",
    corrected: "The services say what the server says.",
    empty: "Every account says the same as its service.",
  },
};
