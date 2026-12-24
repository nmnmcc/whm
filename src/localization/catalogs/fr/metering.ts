import type { MeteringWords } from "../en/metering.ts";

export const metering: MeteringWords = {
  title: "Facturation à la consommation",
  measured: "Mesure",
  used: "Consommé",
  included: "Inclus",
  includedMonthly: "Inclus par mois",
  perUnit: "Prix par Go",
  beyond: (price: string, quantity: string) => `${price} au-delà de ${quantity}`,
  cost: "Coût",
  untilNow: "Ce mois-ci à ce jour",
  period: "Période",
  past: "Consommation passée",
  limit: "Limite de consommation par mois",
  limitHint: "Hors taxes ajoutées",
  noLimit: "Aucune limite",
  tellsAt: (amount: string) => `${amount}, puis un e-mail`,
  stopsAt: (amount: string) => `${amount}, puis suspension`,
  stops: "Suspendre une fois la limite atteinte",
  setLimit: "Fixer la limite",
  schemes: { graduated: "Chaque palier à son prix", reached: "Tout au prix du palier atteint" },
};
