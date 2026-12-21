/** What stands around every page. */
export const frame = {
  areas: {
    overview: "Overview",
    customers: "Customers",
    sales: "Sales",
    billing: "Billing",
    support: "Support",
    catalog: "Catalog",
    setup: "Setup",
    reports: "Reports",
  },
  /** The button that leads to whatever staff make every day. */
  create: "New",
  /** What a number beside a link means, for whoever does not see where it stands. */
  waiting: (count: string) => `Waiting: ${count}`,
  closed: "The pages for customers are closed.",
};
