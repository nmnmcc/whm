export const reports = {
  areas: {
    money: "Money",
    customers: "Customers and sales",
    operations: "Operations",
    logs: "Logs",
  },
  logs: {
    Health: "What needs a look, and what wsctl runs on.",
    DailyWork: "What the daily work did on each day, and whether it ran on time.",
    Activities: "Who did what, and when.",
    ModuleCalls: "What was said to and by panels, registrars and payment providers.",
    Mails: "Every mail that went out, and whether it arrived.",
    IncomingMails: "Every mail that came in, and what became of it.",
    Failures: "Work that went wrong and waits for somebody.",
  },
  find: "Find a report",
  from: "From",
  until: "Until",
  present: (value: string) => `As of ${value}`,
  download: "Download as a table (CSV)",
  incomplete: (value: string) => `Only the first ${value} rows are shown. The file has all of them.`,
  chart: {
    net: (value: string) => `Net income per month in ${value}`,
    newCustomers: "New customers per month",
    orders: "Orders per month",
  },
};
