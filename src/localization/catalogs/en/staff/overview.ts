export const overview = {
  waiting: "Waiting for someone",
  quiet: "Nothing is waiting. Enjoy the calm.",
  orders: "Orders to look at",
  tickets: "Tickets to answer",
  cancellations: "Cancellation requests",
  services: "Services not set up yet",
  failures: "Failed work",
  invoices: "Overdue invoices",
  running: "What is running",
  activeServices: "Active services",
  activeDomains: "Active domains",
  activeCustomers: "Active customers",
  income: "Income",
  today: "Today",
  month: "This month",
  newRelease: {
    title: (version: string) => `wsctl ${version} is out`,
    about: (running: string, day: string) =>
      `It was released on ${day}. This installation runs ${running}. Whoever runs it updates it, as the manual says under Updates.`,
    whatIsNew: "What is new",
  },
};
