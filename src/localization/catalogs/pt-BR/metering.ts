import type { MeteringWords } from "../en/metering.ts";

export const metering: MeteringWords = {
  title: "Cobrança por uso",
  measured: "Medida",
  used: "Usado",
  included: "Incluído",
  includedMonthly: "Incluído por mês",
  perUnit: "Preço por GB",
  beyond: (price: string, quantity: string) => `${price} acima de ${quantity}`,
  cost: "Custo",
  untilNow: "Este mês até agora",
  period: "Período",
  past: "Uso anterior",
  limit: "Limite por mês",
  limitHint: "Sem os impostos adicionados",
  noLimit: "Sem limite",
  tellsAt: (amount: string) => `${amount}, depois um e-mail`,
  stopsAt: (amount: string) => `${amount}, depois suspensão`,
  stops: "Suspender ao atingir o limite",
  setLimit: "Definir limite",
  schemes: { graduated: "Cada faixa pelo próprio preço", reached: "Tudo pelo preço da faixa alcançada" },
};
