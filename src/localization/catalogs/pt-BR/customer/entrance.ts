import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "Com uma conta, você faz pedidos e gerencia seus serviços.",
    closed: "No momento não é possível criar contas aqui.",
    known: "Já tem uma conta? Entrar",
    currency: "Moeda",
    currencyHint: "Seus preços e faturas usam esta moeda. Ela não pode ser alterada depois.",
    create: "Criar a conta",
  },
  verify: {
    intro: "Com isto, você confirma que o endereço é seu.",
    confirm: "Confirmar meu endereço",
    done: "Obrigado! Seu endereço foi confirmado.",
  },
  unsubscribe: {
    intro:
      "Você não receberá mais nossas novidades e ofertas. Faturas e mensagens sobre seus serviços continuam chegando.",
    confirm: "Parar de receber novidades e ofertas",
    done: "Pronto. Você não receberá mais nossas novidades e ofertas.",
  },
};
