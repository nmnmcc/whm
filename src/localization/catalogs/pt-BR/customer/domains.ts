import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("pt-BR");

export const domains: CustomerTexts["domains"] = {
  list: {
    domain: "Domínio",
    status: "Situação",
    expires: "Registrado até",
    renewal: "Renovação",
    automatic: "Automática",
    ends: "Termina",
    price: "Preço",
    find: "Encontrar um domínio",
    empty: "Você ainda não tem domínios.",
    all: "Marcar todos",
    renew: "Colocar no carrinho",
    renewed: "Os domínios marcados que podem ser renovados hoje estão no seu carrinho.",
    unrenewable: (names: string) => `Não renováveis hoje: ${names}`,
  },
  years: (n: Count) => plural(n, { one: `${n.text} ano`, many: `${n.text} anos`, other: `${n.text} anos` }),
  domain: {
    pending: "Este domínio ainda não foi registrado. Faremos isso assim que o pedido for pago e verificado.",
    pendingRegistration: "A entidade de registro está processando este registro. Pode levar vários dias.",
    pendingTransfer: "A transferência para nós está em andamento. Pode levar vários dias.",
    grace: "Este domínio expirou, mas ainda pode ser renovado. Faça isso logo para mantê-lo.",
    redemption:
      "Este domínio expirou e o registro vai excluí-lo em breve. Ainda é possível recuperá-lo, com uma taxa além da renovação.",
    expired: "Este domínio expirou. Escreva para nós se quiser recuperá-lo.",
    toOrder: "Ver o pedido",
    toInvoices: "Ver faturas em aberto",
    since: "Conosco desde",
    order: "Pedido",
  },
  renewal: {
    title: "Renovação",
    isOn: (day: string, years: string, amount: string) =>
      `O domínio é renovado automaticamente: ${amount} por ${years}, com vencimento em ${day}.`,
    premium: "O registro cobra mais por este nome do que por outros. Ele é renovado ano a ano, por um preço próprio.",
    isOff: "O domínio não é renovado. Quando expirar, outra pessoa poderá registrá-lo.",
    from: (day) => `Você pode renová-lo por conta própria a partir de ${day}.`,
    turnOn: "Renovar automaticamente",
    turnOff: "Não renovar",
    question: (name: string) => `Deixar ${name} expirar?`,
    consequence:
      "Quando expirar, sites e e-mails com este nome deixam de funcionar, e outra pessoa poderá registrá-lo.",
  },
  renewals: {
    now: "Renovar agora",
    hint: "Pague seus domínios antecipadamente, por quantos anos quiser e aos preços de hoje. Os adicionais são renovados junto.",
    term: "Por quanto tempo",
    none: "Você não tem domínios para renovar.",
    until: (day) => `Renovação até ${day}`,
    from: (day) => `Possível a partir de ${day}`,
    withFee: (fee) => `Este preço inclui uma taxa de ${fee}, pois o domínio expirou.`,
    more: "Estes são os domínios que expiram primeiro. Encontre os outros pelo nome.",
  },
  extras: {
    title: "Adicionais",
    extra: "Adicional",
    available: "Disponíveis para este domínio",
    yearly: "Preço por ano",
    dueNow: "A pagar agora",
    endsOn: (day) => `Termina em ${day}`,
    question: (name) => `Adicionar “${name}”?`,
    consequence: (amount) => `Você recebe uma fatura de ${amount}. O adicional é ativado assim que ela for paga.`,
    free: "O adicional é ativado na hora, e você não paga nada agora.",
    end: "Cancelar",
    endQuestion: (name) => `Cancelar “${name}”?`,
    endConsequence: {
      idProtection: "Seu nome e endereço passam a aparecer no diretório público.",
      records: "Os registros ficam como estão, mas você não poderá mais alterá-los.",
      forwards: "Os e-mails para os endereços deste domínio deixam de ser encaminhados.",
    },
  },
  nameservers: {
    title: "Servidores de nomes",
    change: "Alterar servidores de nomes",
    unknown: "Não sabemos quais são.",
    ours: "Preencher com os nossos servidores de nomes",
    names: "Nomes de host, um por linha",
    hint: "No mínimo dois. Uma alteração pode levar um dia para chegar a todos.",
  },
  moving: {
    title: "Mudança para outro provedor",
    locked: "O domínio está bloqueado, e ninguém pode levá-lo embora. Desbloqueie-o antes de transferi-lo.",
    unlocked: "O domínio não está bloqueado. Quem tiver o código de transferência pode levá-lo.",
    lock: "Bloquear",
    unlock: "Desbloquear",
    unlockQuestion: (name: string) => `Desbloquear ${name}?`,
    unlockConsequence:
      "Quem tiver o código de transferência poderá então levar o domínio. Bloqueie-o de novo se você ficar.",
    code: "Código de transferência",
    codeHint: "O novo provedor vai pedi-lo. Não o dê a mais ninguém.",
    showCode: "Mostrar o código de transferência",
    mailed: (email: string) => `O registrador envia o código para ${email}.`,
  },
  registrant: {
    title: "Titular",
    hint: "O domínio está registrado com estes dados. Escreva para nós para alterá-los.",
  },
  registry: {
    unknown: "O registrador não responde no momento. Aqui você vê nossos próprios dados.",
  },
};
