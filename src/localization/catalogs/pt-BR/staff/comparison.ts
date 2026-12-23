import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const comparison: StaffTexts["comparison"] = {
  open: "Comparar contas",
  views: "Contas e serviços",
  agree: (count: Count) =>
    plural(count, {
      one: `${count.text} conta idêntica`,
      many: `${count.text} de contas idênticas`,
      other: `${count.text} contas idênticas`,
    }),
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} conta de revendedor, não listada`,
      many: `${count.text} de contas de revendedores, não listadas`,
      other: `${count.text} contas de revendedores, não listadas`,
    }),
  account: "Conta",
  username: "Nome de usuário",
  customer: "Cliente",
  state: "Situação",
  stray: {
    tab: "Só no servidor",
    accounts: "Contas a trazer",
    plan: (name: string) => `Plano “${name}”`,
    noPlan: "Sem plano",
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
    newCustomer: "Novo",
    nobody: "Sem endereço nem domínio",
    since: "Desde",
    billing: "Clientes e cobrança",
    group: "Grupo dos produtos novos",
    newGroup: (server: string) => `Novo grupo “${server}”`,
    due: "Pago até",
    anniversary: "Próximo dia da criação no ciclo",
    oneDay: "Mesmo dia para todas",
    dueOn: "Dia",
    invites: "Enviar aos clientes novos um link de senha",
    submit: "Trazer",
    taken: (count: Count) =>
      plural(count, {
        one: `${count.text} conta trazida`,
        many: `${count.text} de contas trazidas`,
        other: `${count.text} contas trazidas`,
      }),
    left: "Não trazidas",
    why: "Motivo",
    empty: "Nenhuma conta sem serviço",
  },
  lost: {
    tab: "Só aqui",
    intro: "A cobrança termina; o servidor não muda",
    services: "Serviços a encerrar",
    all: (count: Count) =>
      plural(count, {
        one: "O serviço",
        many: `Todos os ${count.text} de serviços`,
        other: `Todos os ${count.text} serviços`,
      }),
    service: "Serviço",
    submit: "Encerrar serviços",
    ended: "Serviços encerrados",
    empty: "Nenhum serviço sem conta",
  },
  different: {
    tab: "Diferentes",
    service: "Serviço",
    differences: "Aqui e no servidor",
    kinds: {
      Domain: "Domínio",
      Username: "Nome de usuário",
      Address: "Endereço IP",
      Plan: "Plano",
      Status: "Situação",
      Since: "Desde",
    },
    change: (kind: string, here: string, there: string) => `${kind}: ${here} → ${there}`,
    none: "nenhum",
    noProduct: "Nenhum produto com este plano",
    submit: "Trazer do servidor",
    corrected: "Serviços atualizados",
    empty: "Nenhuma diferença",
  },
};
