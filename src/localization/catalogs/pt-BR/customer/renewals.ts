import type { CustomerTexts } from "../../en/customer/index.ts";

export const renewals: CustomerTexts["renewals"] = {
  product: "Produto",
  day: "Data",
  automatic: "Renovação automática",
  turnedOn: (name: string) => `${name}: renovação automática ativada`,
  turnedOff: (name: string) => `${name}: renovação automática desativada`,
  domain: "Domínio",
  empty: "Nenhuma renovação",
  nextCharge: "Próxima cobrança",
  inAYear: "Total em 12 meses",
  monthly: (currency: string) => `Por mês, ${currency}`,
  times: (count: string, price: string) => `${count} × ${price}`,
  total: "Total",
  form: {
    title: (name: string) => `Renovar ${name}`,
    until: "Pago até",
    otherWay: "Pagar de outra forma",
    tooEarly: "Não renovável hoje",
    renewed: (name: string) => `${name} renovado`,
    invoice: "Fatura",
  },
};
