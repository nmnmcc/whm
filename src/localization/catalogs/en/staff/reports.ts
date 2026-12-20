export const reports = {
  areas: {
    money: "Money",
    customers: "Customers and sales",
    operations: "Operations",
    logs: "Logs",
  },
  logs: {
    Activities: "Who did what, and when.",
    ModuleCalls: "What was said to and by panels, registrars and payment providers.",
    Mails: "Every mail that went out, and whether it arrived.",
    IncomingMails: "Every mail that came in, and what became of it.",
    Failures: "Work that went wrong and waits for somebody.",
  },
  find: "Find a report",
  present: (value: string) => `As of ${value}`,
  download: "Download as a table (CSV)",
  incomplete: (value: string) => `Only the first ${value} rows are shown. The file has all of them.`,
  chart: {
    role: "chart",
    legend: "What is shown",
    inCurrency: (what: string, currency: string) => `${what} (${currency})`,
    largest: (value: string) => `The ${value} largest. The table has all of them.`,
  },
  empty: "Nothing happened in this time.",
  change: {
    against: (period: string) => `compared with ${period}`,
    more: (share: string) => `${share} more`,
    less: (share: string) => `${share} less`,
    same: "As before",
    fromNothing: "Nothing before",
  },
};
