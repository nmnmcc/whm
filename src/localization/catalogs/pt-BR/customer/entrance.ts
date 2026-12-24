import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    closed: "Novas contas fechadas",
    withOrder: "Nova conta somente com um pedido",
    known: "Entrar com uma conta existente",
    currency: "Moeda",
    currencyHint: "Definitiva",
    create: "Criar conta",
    elsewhere: (provider: string) => `Acesso com ${provider}`,
    emailHint: "Outro endereço precisa de confirmação",
  },
  elsewhere: {
    or: "Ou com",
    with: (name: string) => `Com ${name}`,
    working: "Entrando …",
    cancelled: "Acesso cancelado",
    again: "Entrar",
    unknown: "Não conectado a nenhuma conta",
    register: "Criar conta",
    connectLater: "Contas existentes são conectadas em “Acesso e segurança”",
  },
  verify: {
    confirm: "Confirmar",
    done: "Endereço confirmado",
  },
  invitation: {
    intro: (account: string, company: string) => `Conta de ${account} na ${company}`,
    asYou: (name: string, email: string) => `Acesso: ${name}, ${email}`,
    accept: "Aceitar",
    emailHint: "Outro endereço precisa de confirmação",
    join: "Aceitar",
    known: "Entrar e aceitar",
  },
  servicePassword: {
    once: (time: string) => `Visível uma única vez, até ${time}`,
    show: "Mostrar senha",
  },
  unsubscribe: {
    intro: "Faturas e mensagens sobre serviços continuam chegando",
    confirm: "Cancelar inscrição",
    done: "Inscrição cancelada",
  },
};
