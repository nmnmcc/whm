export const reports = {
  areas: {
    money: "Money",
    customers: "Customers and sales",
    operations: "Operations",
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
