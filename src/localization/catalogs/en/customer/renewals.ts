/** What is paid for again and again: when it is due, by what it is paid, and what a year of it costs. */
export const renewals = {
  product: "Product",
  day: "Date",
  automatic: "Auto-renewal",
  turnedOn: (name: string) => `${name}: auto-renewal on`,
  turnedOff: (name: string) => `${name}: auto-renewal off`,
  domain: "Domain",
  empty: "No renewals",
  nextCharge: "Next charge",
  inAYear: "12 months in all",
  monthly: (currency: string) => `Per month, ${currency}`,
  times: (count: string, price: string) => `${count} × ${price}`,
  total: "Total",
  form: {
    title: (name: string) => `Renew ${name}`,
    /** The title for more than one of them. */
    several: (count: string) => `Renew ${count} products`,
    until: "Paid until",
    otherWay: "Another way",
    tooEarly: "Cannot be renewed today",
    invoiced: "Invoice not paid yet",
    renewed: (name: string) => `Renewed ${name}`,
    invoice: "Invoice",
  },
};
