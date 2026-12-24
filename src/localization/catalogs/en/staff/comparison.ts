import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

/** The accounts of a server beside the services here. */
export const comparison = {
  open: "Account check",
  again: "Check again",
  checked: "Accounts checked",
  at: "Last check",
  accounts: "Accounts",
  agreeing: "Identical",
  different: "Different",
  onlyThere: "Only on the server",
  onlyHere: "Only in wsctl",
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} account of a reseller, not listed`,
      other: `${count.text} accounts of resellers, not listed`,
    }),
  views: "Accounts and services",
  differences: "Differences",
  all: "All",
  empty: "No differences",
  noneAgrees: "No identical accounts",
  account: "Account",
  username: "User name",
  customer: "Customer",
  state: "State",
  field: "Field",
  treatment: "Action",
  none: "none",
  noProduct: "No product with this plan",
  kinds: {
    Domain: "Domain",
    Username: "User name",
    Address: "IP address",
    Plan: "Plan",
    Status: "State",
    Since: "Since",
  },
  /** What becomes of a difference. */
  settle: { Here: "Update wsctl", There: "Update server", End: "End service" },
  apply: (count: Count) => plural(count, { one: `Apply ${count.text} change`, other: `Apply ${count.text} changes` }),
  applied: (count: Count) =>
    plural(count, { one: `${count.text} change applied`, other: `${count.text} changes applied` }),
  ordered: (count: Count) =>
    plural(count, {
      one: `${count.text} change ordered at the server`,
      other: `${count.text} changes ordered at the server`,
    }),
  effects: {
    plan: (plan: string, name: string) => `Plan “${plan}”, ${name}`,
    suspend: (name: string) => `Suspend ${name}`,
    resume: (name: string) => `Reactivate ${name}`,
    end: (service: string) => `End ${service}`,
    monthly: (amount: string) => `${amount} / month`,
  },
  /** Makes a service of an account that only the server has. */
  take: {
    title: (name: string) => `Take over ${name}`,
    submit: "Take over",
    newCustomer: "New customer",
    another: "Another customer",
    same: (plan: string) => `Other accounts with the plan “${plan}”`,
    sameNone: "Other accounts without a plan",
    all: (count: Count) => plural(count, { one: "The account", other: `All ${count.text} accounts` }),
    product: "Product",
    newProduct: "New product",
    cycle: "Billing cycle",
    price: "Price",
    email: "E-mail address",
    nobody: "No address or domain",
    since: "Since",
    group: "Group of new products",
    newGroup: (server: string) => `New group “${server}”`,
    due: "Paid until",
    anniversary: "Next creation day in the cycle",
    oneDay: "Same day for all",
    dueOn: "Day",
    invites: "Send new customers a password link",
    taken: (count: Count) =>
      plural(count, { one: `${count.text} account taken over`, other: `${count.text} accounts taken over` }),
    left: "Not taken over",
    why: "Reason",
  },
};
