import type { MeteringWords } from "../en/metering.ts";

export const metering: MeteringWords = {
  title: "Abrechnung nach Verbrauch",
  measured: "Messwert",
  used: "Verbraucht",
  included: "Enthalten",
  includedMonthly: "Im Monat enthalten",
  perUnit: "Preis je GB",
  beyond: (price: string, quantity: string) => `${price} über ${quantity}`,
  cost: "Kosten",
  untilNow: "Dieser Monat bis jetzt",
  period: "Zeitraum",
  past: "Früherer Verbrauch",
  limit: "Verbrauchsgrenze pro Monat",
  limitHint: "Ohne Steuern, die hinzukommen",
  noLimit: "Keine Grenze",
  tellsAt: (amount: string) => `${amount}, dann eine E-Mail`,
  stopsAt: (amount: string) => `${amount}, dann gesperrt`,
  stops: "Beim Erreichen sperren",
  setLimit: "Verbrauchsgrenze festlegen",
  schemes: { graduated: "Jede Stufe zu ihrem Preis", reached: "Alles zum Preis der erreichten Stufe" },
};
