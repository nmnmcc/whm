import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  welcome: (company: string): string => `Boas-vindas à ${company}`,
  about: (company: string): string =>
    `Faça pedidos na ${company}, cuide dos seus serviços e receba ajuda quando precisar.`,
  hello: (name: string): string => `Olá, ${name}`,
  issues: "Problemas e manutenção",
  unpaid: "A pagar",
  allInvoices: "Todas as faturas",
  allPaid: "Está tudo pago.",
  due: (day: string): string => `Vence em ${day}`,
  wasDue: (day: string): string => `Venceu em ${day}`,
  quotes: "Orçamentos para você",
  allQuotes: "Todos os orçamentos",
  validUntil: (day: string): string => `Válido até ${day}`,
  ending: "Domínios que vencem em breve",
  allDomains: "Todos os domínios",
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
