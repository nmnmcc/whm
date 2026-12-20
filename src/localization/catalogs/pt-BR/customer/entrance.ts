import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "Com uma conta, você faz pedidos e gerencia seus serviços.",
    closed: "No momento não é possível criar contas aqui.",
    withOrder: "Sua conta é criada com o primeiro pedido. Escolha algo na loja e você voltará aqui ao fazer o pedido.",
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
  invitation: {
    intro: (account: string, company: string) => `Você recebeu um convite para a conta de ${account} na ${company}.`,
    asYou: (name: string, email: string) => `Você entrou como ${name} (${email}).`,
    accept: "Aceitar o convite",
    isNew: "Escolha uma senha para poder entrar aqui a partir de agora.",
    emailHint: "Se usar um endereço diferente daquele para o qual escrevemos, você precisará confirmá-lo.",
    join: "Definir a senha e continuar",
    known: "Já entrou aqui antes? Entre para aceitar",
  },
  unsubscribe: {
    intro:
      "Você não receberá mais nossas novidades e ofertas. Faturas e mensagens sobre seus serviços continuam chegando.",
    confirm: "Parar de receber novidades e ofertas",
    done: "Pronto. Você não receberá mais nossas novidades e ofertas.",
  },
};
