import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const comparison: StaffTexts["comparison"] = {
  open: "Conferência de contas",
  again: "Conferir novamente",
  checked: "Contas conferidas",
  at: "Última conferência",
  accounts: "Contas",
  agreeing: "Idênticas",
  different: "Diferentes",
  onlyThere: "Só no servidor",
  onlyHere: "Só no wsctl",
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} conta de revendedor, não listada`,
      many: `${count.text} de contas de revendedores, não listadas`,
      other: `${count.text} contas de revendedores, não listadas`,
    }),
  views: "Contas e serviços",
  differences: "Diferenças",
  all: "Todas",
  empty: "Nenhuma diferença",
  noneAgrees: "Nenhuma conta idêntica",
  account: "Conta",
  username: "Nome de usuário",
  customer: "Cliente",
  state: "Situação",
  field: "Campo",
  treatment: "Ação",
  none: "nenhum",
  noProduct: "Nenhum produto com este plano",
  kinds: {
    Domain: "Domínio",
    Username: "Nome de usuário",
    Address: "Endereço IP",
    Plan: "Plano",
    Status: "Situação",
    Since: "Desde",
  },
  settle: { Here: "Atualizar o wsctl", There: "Atualizar o servidor", End: "Encerrar serviço" },
  apply: (count: Count) =>
    plural(count, {
      one: `Aplicar ${count.text} alteração`,
      many: `Aplicar ${count.text} de alterações`,
      other: `Aplicar ${count.text} alterações`,
    }),
  applied: (count: Count) =>
    plural(count, {
      one: `${count.text} alteração aplicada`,
      many: `${count.text} de alterações aplicadas`,
      other: `${count.text} alterações aplicadas`,
    }),
  ordered: (count: Count) =>
    plural(count, {
      one: `${count.text} alteração solicitada ao servidor`,
      many: `${count.text} de alterações solicitadas ao servidor`,
      other: `${count.text} alterações solicitadas ao servidor`,
    }),
  effects: {
    plan: (plan: string, name: string) => `Plano “${plan}”, ${name}`,
    suspend: (name: string) => `Suspender ${name}`,
    resume: (name: string) => `Reativar ${name}`,
    end: (service: string) => `Encerramento de ${service}`,
    monthly: (amount: string) => `${amount} / mês`,
  },
  take: {
    title: (name: string) => `Trazer ${name}`,
    submit: "Trazer",
    newCustomer: "Novo cliente",
    another: "Outro cliente",
    same: (plan: string) => `Outras contas com o plano “${plan}”`,
    sameNone: "Outras contas sem plano",
    all: (count: Count) =>
      plural(count, {
        one: "A conta",
        many: `Todas as ${count.text} de contas`,
        other: `Todas as ${count.text} contas`,
      }),
    product: "Produto",
    newProduct: "Produto novo",
    cycle: "Ciclo de cobrança",
    price: "Preço",
    email: "Endereço de e-mail",
    nobody: "Sem endereço nem domínio",
    since: "Desde",
    group: "Grupo dos produtos novos",
    newGroup: (server: string) => `Novo grupo “${server}”`,
    due: "Pago até",
    anniversary: "Próximo dia da criação no ciclo",
    oneDay: "Mesmo dia para todas",
    dueOn: "Dia",
    invites: "Enviar aos clientes novos um link de senha",
    taken: (count: Count) =>
      plural(count, {
        one: `${count.text} conta trazida`,
        many: `${count.text} de contas trazidas`,
        other: `${count.text} contas trazidas`,
      }),
    left: "Não trazidas",
    why: "Motivo",
  },
};
