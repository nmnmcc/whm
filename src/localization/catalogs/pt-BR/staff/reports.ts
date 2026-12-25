import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Dinheiro",
    customers: "Clientes e vendas",
    operations: "Operação e suporte",
  },
  find: "Buscar relatório",
  table: { name: "Relatório", value: "Valor" },
  figures: {
    ways: (count) =>
      plural(count, {
        one: `${count.text} forma de pagamento`,
        many: `${count.text} de formas de pagamento`,
        other: `${count.text} formas de pagamento`,
      }),
    countries: (count) =>
      plural(count, { one: `${count.text} país`, many: `${count.text} de países`, other: `${count.text} países` }),
    customers: (count) =>
      plural(count, {
        one: `${count.text} cliente`,
        many: `${count.text} de clientes`,
        other: `${count.text} clientes`,
      }),
    services: (count) =>
      plural(count, {
        one: `${count.text} serviço`,
        many: `${count.text} de serviços`,
        other: `${count.text} serviços`,
      }),
    departures: (count) =>
      plural(count, { one: `${count.text} saída`, many: `${count.text} de saídas`, other: `${count.text} saídas` }),
    causes: (count) =>
      plural(count, { one: `${count.text} causa`, many: `${count.text} de causas`, other: `${count.text} causas` }),
    orders: (count) =>
      plural(count, { one: `${count.text} pedido`, many: `${count.text} de pedidos`, other: `${count.text} pedidos` }),
    affiliates: (count) =>
      plural(count, {
        one: `${count.text} afiliado`,
        many: `${count.text} de afiliados`,
        other: `${count.text} afiliados`,
      }),
    domains: (count) =>
      plural(count, {
        one: `${count.text} domínio`,
        many: `${count.text} de domínios`,
        other: `${count.text} domínios`,
      }),
    entries: (count) =>
      plural(count, { one: `${count.text} item`, many: `${count.text} de itens`, other: `${count.text} itens` }),
    mails: (count) =>
      plural(count, { one: `${count.text} e-mail`, many: `${count.text} de e-mails`, other: `${count.text} e-mails` }),
    tickets: (count) =>
      plural(count, {
        one: `${count.text} chamado`,
        many: `${count.text} de chamados`,
        other: `${count.text} chamados`,
      }),
    tags: (count) =>
      plural(count, {
        one: `${count.text} etiqueta`,
        many: `${count.text} de etiquetas`,
        other: `${count.text} etiquetas`,
      }),
    answers: (count) =>
      plural(count, {
        one: `${count.text} resposta`,
        many: `${count.text} de respostas`,
        other: `${count.text} respostas`,
      }),
    opinions: (count) =>
      plural(count, {
        one: `${count.text} opinião`,
        many: `${count.text} de opiniões`,
        other: `${count.text} opiniões`,
      }),
    origins: (count) =>
      plural(count, { one: `${count.text} origem`, many: `${count.text} de origens`, other: `${count.text} origens` }),
    projects: (count) =>
      plural(count, {
        one: `${count.text} projeto`,
        many: `${count.text} de projetos`,
        other: `${count.text} projetos`,
      }),
    rating: (count) => `${count.text} de 5`,
  },
  all: (count) => `Todos (${count})`,
  books: {
    notSetUp: "Contas não definidas",
    setUp: "Definir as contas",
    journal: "Diário (CSV)",
    datev: "DATEV (CSV)",
    datevNotSetUp: "DATEV: faltam os números de consultor e de cliente",
    datevTwoYears: "DATEV: só dias de um mesmo exercício fiscal",
    left: "DATEV: só euros, sem faturas com dois impostos",
  },
  exports: {
    empty: "Nenhuma exportação",
    kind: "Conteúdo",
    kinds: {
      customers: "Clientes",
      domains: "Domínios",
      invoices: "Faturas",
      lines: "Linhas das faturas",
      corrections: "Notas de crédito e de débito",
      orders: "Pedidos",
      quotes: "Orçamentos",
      billables: "Itens faturáveis",
      commissions: "Comissões dos afiliados",
      services: "Serviços",
      transactions: "Pagamentos e reembolsos",
    },
    columns: "Colunas",
    filters: "Filtros",
    filtersHint: (most: string) => `Até ${most}`,
    add: "Adicionar filtro",
    column: "Coluna",
    test: "Condição",
    tests: {
      contains: "contém",
      is: "é",
      atLeast: "pelo menos",
      atMost: "no máximo",
      from: "em ou depois de",
      until: "em ou antes de",
    },
    value: "Valor",
    amountHint: "Na moeda de cada linha",
    download: "Baixar (CSV)",
    export: "Exportar",
  },
  present: (value: string) => `Em ${value}`,
  download: "CSV",
  incomplete: (value: string) => `Primeiras ${value} linhas; todas no arquivo`,
  chart: {
    inCurrency: (what: string, currency: string) => `${what} (${currency})`,
    largest: (value: string) => `${value} maiores; todos na tabela`,
  },
  empty: "Nenhum dado neste período",
  change: {
    against: (period: string) => `em comparação com ${period}`,
    more: (share: string) => `${share} a mais`,
    less: (share: string) => `${share} a menos`,
    same: "Sem alteração",
    fromNothing: "Nenhum antes",
  },
};
