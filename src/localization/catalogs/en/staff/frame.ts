/** What stands around every page. */
export const frame = {
  areas: {
    customers: "Customers",
    sales: "Sales",
    billing: "Billing",
    support: "Support",
    content: "Content",
    catalog: "Catalog",
    setup: "Setup",
    reports: "Reports",
    logs: "Logs",
  },
  /** The button that leads to whatever staff make every day. */
  create: "New",
  /** What a number beside a link means, for whoever does not see where it stands. */
  waiting: (count: string) => `Waiting: ${count}`,
};
