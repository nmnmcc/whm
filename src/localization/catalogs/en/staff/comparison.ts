import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

/** The accounts of a server beside the services here. */
export const comparison = {
  /** The way there from the page of a server. */
  open: "Compare accounts",
  views: "Accounts and services",
  agree: (count: Count) =>
    plural(count, { one: `${count.text} identical account`, other: `${count.text} identical accounts` }),
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} account of a reseller, not listed`,
      other: `${count.text} accounts of resellers, not listed`,
    }),
  account: "Account",
  username: "User name",
  customer: "Customer",
  state: "State",
  stray: {
    tab: "Only on the server",
    accounts: "Accounts to take over",
    plan: (name: string) => `Plan “${name}”`,
    noPlan: "No plan",
    all: (count: Count) => plural(count, { one: "The account", other: `All ${count.text} accounts` }),
    product: "Product",
    newProduct: "New product",
    cycle: "Billing cycle",
    price: "Price",
    email: "E-mail address",
    newCustomer: "New",
    nobody: "No address or domain",
    since: "Since",
    billing: "Customers and billing",
    group: "Group of new products",
    newGroup: (server: string) => `New group “${server}”`,
    due: "Paid until",
    anniversary: "Next creation day in the cycle",
    oneDay: "Same day for all",
    dueOn: "Day",
    invites: "Send new customers a password link",
    submit: "Take over",
    taken: (count: Count) =>
      plural(count, { one: `${count.text} account taken over`, other: `${count.text} accounts taken over` }),
    left: "Not taken over",
    why: "Reason",
    empty: "No accounts without a service",
  },
  lost: {
    tab: "Only here",
    intro: "Billing ends; the server stays unchanged",
    services: "Services to end",
    all: (count: Count) => plural(count, { one: "The service", other: `All ${count.text} services` }),
    service: "Service",
    submit: "End services",
    ended: "Services ended",
    empty: "No services without an account",
  },
  different: {
    tab: "Different",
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
    noProduct: "No product with this plan",
    submit: "Take over from the server",
    corrected: "Services updated",
    empty: "No differences",
  },
};
