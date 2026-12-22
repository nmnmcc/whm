import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("pt-BR");

export const home: CustomerTexts["home"] = {
  welcome: (company: string): string => `Boas-vindas à ${company}`,
  about: (company: string): string =>
    `Faça pedidos na ${company}, cuide dos seus serviços e receba ajuda quando precisar.`,
  hello: (name: string): string => `Olá, ${name}`,
  waiting: {
    title: "Aguardando você",
    nothing: "Você não precisa fazer nada no momento.",
    pay: (amount: string): string => `${amount} a pagar`,
    overdue: (day: string): string => `Em atraso desde ${day}`,
    partOverdue: (amount: string, day: string): string => `${amount} desse valor em atraso desde ${day}`,
    domains: (n: Count): string =>
      plural(n, {
        one: "Um domínio vence se você não o renovar",
        many: `${n.text} de domínios vencem se você não os renovar`,
        other: `${n.text} domínios vencem se você não os renovar`,
      }),
    until: (day: string): string => `Registrado até ${day}`,
    renew: "Renovar",
    tickets: (n: Count): string =>
      plural(n, {
        one: "Respondemos ao seu chamado",
        many: `Respondemos a ${n.text} de chamados`,
        other: `Respondemos a ${n.text} chamados`,
      }),
    read: "Ler a resposta",
    quotes: (n: Count): string =>
      plural(n, {
        one: "Um orçamento aguarda sua decisão",
        many: `${n.text} de orçamentos aguardam sua decisão`,
        other: `${n.text} orçamentos aguardam sua decisão`,
      }),
    consider: "Ver o orçamento",
    ended: "Sua forma de pagamento venceu",
    more: (n: Count): string => `e mais ${n.text}`,
  },
  due: (day: string): string => `Vence em ${day}`,
  wasDue: (day: string): string => `Venceu em ${day}`,
  allQuotes: "Todos os orçamentos",
  validUntil: (day: string): string => `Válido até ${day}`,
  allServices: "Todos os serviços",
  noServices: "Você ainda não tem serviços. Eles estão na loja.",
  allTickets: "Todos os chamados",
  noTickets: "Você ainda não nos perguntou nada.",
  offers: "O que oferecemos",
  allOffers: "Todos os produtos e preços",
  questions: "Dúvidas?",
  helping: "A ajuda tem muitas respostas. Se a sua não estiver lá, escreva para nós.",
  helpOnly: "A ajuda tem muitas respostas.",
};
