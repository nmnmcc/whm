import type { CustomerTexts } from "../../en/customer/index.ts";

export const renewals: CustomerTexts["renewals"] = {
  product: "Produkt",
  day: "Datum",
  automatic: "Automatische Verlängerung",
  turnedOn: (name: string) => `${name}: automatische Verlängerung an`,
  turnedOff: (name: string) => `${name}: automatische Verlängerung aus`,
  domain: "Domain",
  empty: "Keine Verlängerungen",
  nextCharge: "Nächste Abbuchung",
  inAYear: "12 Monate insgesamt",
  monthly: (currency: string) => `Pro Monat, ${currency}`,
  times: (count: string, price: string) => `${count} × ${price}`,
  total: "Summe",
  form: {
    title: (name: string) => `${name} verlängern`,
    several: (count: string) => `${count} Produkte verlängern`,
    until: "Bezahlt bis",
    otherWay: "Anders bezahlen",
    tooEarly: "Heute nicht verlängerbar",
    invoiced: "Rechnung noch offen",
    renewed: (name: string) => `${name} verlängert`,
    invoice: "Rechnung",
  },
};
