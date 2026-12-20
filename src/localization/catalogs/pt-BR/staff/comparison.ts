import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const comparison: StaffTexts["comparison"] = {
  open: "Comparar contas",
  views: "Contas e serviços",
  agree: (count: Count) =>
    plural(count, {
      one: `${count.text} conta corresponde ao seu serviço.`,
      many: `${count.text} de contas correspondem aos seus serviços.`,
      other: `${count.text} contas correspondem aos seus serviços.`,
    }),
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} conta de revendedor fica de fora, pois o cliente dela pertence ao revendedor.`,
      many: `${count.text} de contas de revendedores ficam de fora, pois os clientes delas pertencem aos revendedores.`,
      other: `${count.text} contas de revendedores ficam de fora, pois os clientes delas pertencem aos revendedores.`,
    }),
  account: "Conta",
  username: "Nome de usuário",
  customer: "Cliente",
  state: "Situação",
  stray: {
    tab: "Só no servidor",
    intro:
      "Nenhum serviço aqui tem estas contas. As que você escolher viram serviços do cliente com o mesmo endereço de e-mail, ou de um cliente novo. Uma conta sem endereço de e-mail fica com o endereço postmaster do seu domínio.",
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
    newProduct: "Um produto novo",
    newProductHint: "Ele recebe o nome do plano e não aparece na loja.",
    cycle: "Ciclo de cobrança",
    price: "Preço",
    email: "Endereço de e-mail",
    newCustomer: "Novo",
    nobody: "Ninguém: sem endereço nem domínio",
    since: "Desde",
    billing: "Clientes e cobrança",
    group: "Grupo dos produtos novos",
    newGroup: (server: string) => `Um grupo novo “${server}”`,
    due: "Pago até",
    anniversary: "Dia da criação",
    anniversaryHint: "No ciclo da conta, o próximo desses dias depois de hoje.",
    oneDay: "Um dia para todas",
    dueOn: "Dia",
    invites: "Enviar aos clientes novos um link para escolher a senha",
    invitesHint: "Se não, você pode enviá-lo depois na página do cliente.",
    submit: "Trazer",
    taken: (count: Count) =>
      plural(count, {
        one: `${count.text} conta agora é um serviço.`,
        many: `${count.text} de contas agora são serviços.`,
        other: `${count.text} contas agora são serviços.`,
      }),
    left: "Não trazidas",
    why: "Motivo",
    empty: "Toda conta do servidor tem um serviço aqui.",
  },
  lost: {
    tab: "Só aqui",
    intro:
      "O servidor não tem conta para estes serviços. Encerrá-los não pede nada ao servidor, e eles deixam de ser cobrados.",
    services: "Serviços a encerrar",
    all: (count: Count) =>
      plural(count, {
        one: "O serviço",
        many: `Todos os ${count.text} de serviços`,
        other: `Todos os ${count.text} serviços`,
      }),
    service: "Serviço",
    submit: "Encerrar serviços",
    ended: "Os serviços foram encerrados.",
    empty: "Todo serviço aqui tem sua conta no servidor.",
  },
  different: {
    tab: "Diferentes",
    intro: "Estas contas dizem algo diferente dos seus serviços. O que você escolher, os serviços trazem do servidor.",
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
    noProduct: "Nenhum produto tem este plano.",
    submit: "Trazer do servidor",
    corrected: "Os serviços agora dizem o mesmo que o servidor.",
    empty: "Toda conta diz o mesmo que o seu serviço.",
  },
};
