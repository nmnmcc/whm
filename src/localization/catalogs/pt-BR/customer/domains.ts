import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("pt-BR");

export const domains: CustomerTexts["domains"] = {
  list: {
    status: "Situação",
    expires: "Registrado até",
    find: "Buscar domínio",
  },
  years: (n: Count) => plural(n, { one: `${n.text} ano`, many: `${n.text} anos`, other: `${n.text} anos` }),
  domain: {
    pending: "Aguardando pagamento e análise",
    pendingRegistration: "Registro em andamento, até vários dias",
    pendingTransfer: "Transferência em andamento, até vários dias",
    grace: "Vencido, ainda renovável",
    redemption: "Vencido, exclusão próxima; renovável com taxa",
    expired: "Vencido",
    toOrder: "Pedido",
    toInvoices: "Faturas em aberto",
    since: "Início",
    order: "Pedido",
  },
  renewal: {
    title: "Renovação",
    isOn: (day: string, years: string, amount: string) => `${day}: ${amount} por ${years}`,
    premium: "Nome premium, anual com preço próprio",
    isOff: "Desativada",
    from: (day) => `Renovável a partir de ${day}`,
    turnOn: "Renovar automaticamente",
    turnOff: "Encerrar a renovação automática",
    question: (name: string) => `Deixar ${name} vencer`,
    consequence: "Sites e e-mails param no vencimento; o nome fica livre",
  },
  renewals: {
    term: "Prazo",
    until: (day) => `Até ${day}`,
    withFee: (fee) => `Inclui taxa de ${fee} por vencimento`,
  },
  extras: {
    title: "Adicionais",
    extra: "Adicional",
    available: "Disponíveis",
    yearly: "Preço por ano",
    dueNow: "A pagar agora",
    endsOn: (day) => `Termina em ${day}`,
    question: (name) => `Adicionar ${name}`,
    consequence: (amount) => `Fatura de ${amount}; ativo após o pagamento`,
    free: "Ativo na hora, nada a pagar",
    end: "Cancelar",
    endQuestion: (name) => `Cancelar ${name}`,
    endConsequence: {
      idProtection: "Nome e endereço ficam públicos",
      records: "Os registros ficam, sem alteração possível",
      forwards: "O encaminhamento para",
    },
  },
  nameservers: {
    title: "Servidores de nomes",
    change: "Editar servidores de nomes",
    unknown: "Desconhecidos",
    ours: "Usar os padrão",
    names: "Nomes de host",
    hint: "Um por linha, no mínimo dois",
  },
  moving: {
    title: "Transferência para outro provedor",
    locked: "Bloqueado",
    unlocked: "Não bloqueado",
    lock: "Bloquear",
    unlock: "Desbloquear",
    unlockQuestion: (name: string) => `Desbloquear ${name}`,
    unlockConsequence: "Transferível com o código de transferência",
    code: "Código de transferência",
    showCode: "Mostrar",
    mailed: (email: string) => `Enviado pelo registrador a ${email}`,
  },
  registrant: {
    title: "Titular",
  },
  registry: {
    unknown: "O registrador não responde; dados próprios exibidos",
  },
};
