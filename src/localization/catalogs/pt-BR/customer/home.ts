import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("pt-BR");

export const home: CustomerTexts["home"] = {
  about: (company: string): string => `Produtos e suporte da ${company}`,
  waiting: {
    title: "Pendências",
    pay: (amount: string): string => `${amount} a pagar`,
    overdue: (day: string): string => `Em atraso desde ${day}`,
    partOverdue: (amount: string, day: string): string => `${amount} em atraso desde ${day}`,
    domains: (n: Count): string =>
      plural(n, {
        one: `${n.text} domínio a vencer`,
        many: `${n.text} de domínios a vencer`,
        other: `${n.text} domínios a vencer`,
      }),
    until: (day: string): string => `Registrado até ${day}`,
    renew: "Renovar",
    tickets: (n: Count): string =>
      plural(n, {
        one: `${n.text} chamado respondido`,
        many: `${n.text} de chamados respondidos`,
        other: `${n.text} chamados respondidos`,
      }),
    read: "Ler",
    quotes: (n: Count): string =>
      plural(n, {
        one: `${n.text} orçamento em aberto`,
        many: `${n.text} de orçamentos em aberto`,
        other: `${n.text} orçamentos em aberto`,
      }),
    consider: "Ler",
    ended: "Forma de pagamento vencida",
    more: (n: Count): string => `e mais ${n.text}`,
  },
  due: (day: string): string => `Vence em ${day}`,
  wasDue: (day: string): string => `Venceu em ${day}`,
  allQuotes: "Todos os orçamentos",
  validUntil: (day: string): string => `Válido até ${day}`,
  allServices: "Todos os serviços",
  allTickets: "Todos os chamados",
  offers: "Produtos",
  allOffers: "Todos",
};
