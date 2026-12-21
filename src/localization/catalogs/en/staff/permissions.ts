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
    projects: "Projects",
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
    "services.passwords": "See and set passwords and transfer codes, sign in to panels",
    "services.commands": "Have panels and registrars do something",
    "projects.all": "All projects, not only one’s own",
    "projects.create": "Start projects",
    "projects.edit": "Edit projects, their links and the time of others",
    "projects.bill": "Bill time worked",
    "settings.panels": "Sign in to the panels of servers",
  },
  granted: (area: string, what: string) => `${area}: ${what}`,
};
