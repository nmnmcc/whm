import type { CustomerTexts } from "../../en/customer/index.ts";

export const products: CustomerTexts["products"] = {
  all: "Alle",
  parts: { website: "Websites", domain: "Domains", service: "Dienste", ended: "Beendet" },
  kinds: { website: "Website", domain: "Domain", service: "Dienst" },
  name: "Name",
  kind: "Art",
  used: "Nutzung",
  automatic: "Auto",
  on: "An",
  off: "Aus",
  once: "Einmalig",
  search: "Name oder Domain",
  renewals: { automatic: "Automatisch", manual: "Manuell", soon: (days: string) => `In den nächsten ${days} Tagen` },
  empty: "Keine Produkte",
  export: "Exportieren",
  renew: "Verlängern",
  turnOn: "Automatische Verlängerung einschalten",
  turnOff: "Automatische Verlängerung ausschalten",
  turnedOff: "Jedes Produkt endet mit dem bezahlten Zeitraum",
  domainSettings: "Domain-Einstellungen",
  perYears: (price: string, years: string) => `${price} / ${years} Jahre`,
};
