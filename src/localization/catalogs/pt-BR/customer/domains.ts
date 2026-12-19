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
  },
  years: (n: Count) => plural(n, { one: `${n.text} ano`, many: `${n.text} anos`, other: `${n.text} anos` }),
  domain: {
    pending: "Este domínio ainda não foi registrado. Faremos isso assim que o pedido for pago e verificado.",
    pendingTransfer: "A transferência para nós está em andamento. Pode levar vários dias.",
    grace: "Este domínio expirou, mas ainda pode ser renovado. Pague logo a fatura para mantê-lo.",
    expired: "Este domínio expirou. Escreva para nós se quiser recuperá-lo.",
    toOrder: "Ver o pedido",
    toInvoices: "Ver faturas em aberto",
    since: "Conosco desde",
    order: "Pedido",
    idProtection: "Proteção de identidade",
    idProtected: "Seus dados não ficam públicos.",
  },
  renewal: {
    title: "Renovação",
    isOn: (day: string, years: string, amount: string) =>
      `O domínio é renovado automaticamente: ${amount} por ${years}, com vencimento em ${day}.`,
    isOff: "O domínio não é renovado. Quando expirar, outra pessoa poderá registrá-lo.",
    turnOn: "Renovar automaticamente",
    turnOff: "Não renovar",
    question: (name: string) => `Deixar ${name} expirar?`,
    consequence:
      "Quando expirar, sites e e-mails com este nome deixam de funcionar, e outra pessoa poderá registrá-lo.",
  },
  nameservers: {
    title: "Servidores de nomes",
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
