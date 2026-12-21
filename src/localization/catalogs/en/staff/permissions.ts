/** What a role or a key grants. */
export const permissions = {
  everything: "Everything, now and in the future",
  nothing: "Nothing yet",
  areas: {
    customers: "Customers",
    orders: "Orders",
    billing: "Billing",
    services: "Services and domains",
    support: "Support",
    catalog: "Catalog",
    content: "Content",
    reports: "Reports",
    settings: "Settings",
    admins: "Administrators",
    logs: "Logs",
  },
  /** What may be done in an area. To look at it is what its own name grants. */
  verbs: {
    look: "See",
    change: "Change",
    delete: "Delete",
  },
  special: {
    "customers.close": "Close accounts",
    "customers.access": "Decide who can sign in and who gets mails",
    "customers.act": "Act as a customer in their account",
    "billing.refunds": "Refund payments",
    "billing.disputes": "See disputed payments",
    "billing.disputes.answer": "Answer disputes with evidence",
    "billing.disputes.close": "Give up disputes",
    "billing.balances": "See the balances at payment providers",
    "services.passwords": "See and set passwords and transfer codes, sign in to panels",
    "services.commands": "Have panels and registrars do something",
  },
  granted: (area: string, what: string) => `${area}: ${what}`,
};
