import { type Count, pluralOf } from "../../../Plural.ts";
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
    accounts: "Contas",
    byDays: "Período livre",
    years: "Anos",
    months: "Meses",
    states: {
      unplaced: "Conta ausente",
      running: "Em andamento",
      changed: "Lançamentos posteriores",
      open: "Não entregue",
      handed: "Entregue",
    },
    entries: "Lançamentos",
    count: (count: Count): string =>
      plural(count, {
        one: `${count.text} lançamento`,
        many: `${count.text} de lançamentos`,
        other: `${count.text} lançamentos`,
      }),
    empty: "Nenhum lançamento",
    handOver: (count: Count): string =>
      plural(count, {
        one: `Marcar ${count.text} lançamento como entregue`,
        many: `Marcar ${count.text} de lançamentos como entregues`,
        other: `Marcar ${count.text} lançamentos como entregues`,
      }),
    unplaced: {
      at: (rate: string): string => `Sem conta de receita para ${rate}`,
      from: (country: string, rate: string): string => `Sem conta de receita para ${country} com ${rate}`,
    },
    setAccount: "Definir a conta",
    files: "Arquivos",
    all: "Todos os lançamentos",
    takeBack: "Desfazer a entrega",
    takeBackQuestion: (day: string): string => `Desfazer a entrega de ${day}?`,
    takeBackConsequence: (count: Count): string =>
      plural(count, {
        one: `${count.text} lançamento passa a contar como não entregue`,
        many: `${count.text} de lançamentos passam a contar como não entregues`,
        other: `${count.text} lançamentos passam a contar como não entregues`,
      }),
    omitted: (count: Count): string =>
      plural(count, {
        one: `${count.text} lançamento fora do arquivo DATEV`,
        many: `${count.text} de lançamentos fora do arquivo DATEV`,
        other: `${count.text} lançamentos fora do arquivo DATEV`,
      }),
    reasons: { currency: "Outra moeda", two_taxes: "Dois impostos" },
    revenue: "Conta de receita",
    digits: (count: Count): string => `${count.text} dígitos`,
    onlyFrom: (country: string): string => `Só para compras de: ${country}`,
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
    conditions: {
      contains: (column: string, value: string) => `${column} contém ${value}`,
      is: (column: string, value: string) => `${column}: ${value}`,
      atLeast: (column: string, value: string) => `${column}: pelo menos ${value}`,
      atMost: (column: string, value: string) => `${column}: no máximo ${value}`,
      from: (column: string, value: string) => `${column}: a partir de ${value}`,
      until: (column: string, value: string) => `${column}: até ${value}`,
    },
    rows: "Linhas",
    order: "Ordem no arquivo",
    preview: "Prévia",
    first: (shown: string, all: string) => `Primeiras ${shown} de ${all}`,
    nothing: "Nenhuma linha",
    waits: "Prévia assim que cada filtro tiver um valor",
  },
  sending: {
    open: "Enviar regularmente",
    edit: "Editar envio regular",
    title: "Envios regulares",
    what: "Conteúdo",
    when: "Agenda",
    recipients: "Destinatários",
    next: "Próximo envio",
    last: "Último envio",
    never: "Ainda não",
    paused: "Pausado",
    rhythm: "Frequência",
    rhythms: { Daily: "Todo dia", Weekly: "Toda semana", Monthly: "Todo mês", Quarterly: "Todo trimestre" },
    daily: (hour: string) => `Todo dia, ${hour}`,
    weekly: (day: string, hour: string) => `Toda semana, ${day}, ${hour}`,
    monthly: (day: string, hour: string) => `Todo mês, dia ${day}, ${hour}`,
    quarterly: (hour: string) => `No primeiro dia do trimestre, ${hour}`,
    weekday: "Dia da semana",
    day: "Dia do mês",
    dayHint: "De 1 a 28",
    hour: "Horário",
    periods: { yesterday: "Ontem", seven_days: "Últimos 7 dias", last_quarter: "Trimestre passado" },
    addReport: "Adicionar relatório",
    addExport: "Adicionar exportação",
    withFiles: "Relatórios também em arquivos CSV",
    filesHint: "Exportações sempre vão como arquivo",
    colleagues: "Equipe",
    addresses: "Outros endereços",
    addressesHint: (most: string) =>
      `Um por linha, até ${most}; números e arquivos, sem links para as páginas da equipe`,
    send: "Enviar agora",
    sent: "Enviado",
    pause: "Pausar",
    resume: "Retomar",
    unreached: "Sem acesso a todo o conteúdo",
    question: (what: string) => `Excluir o envio regular de ${what}`,
    consequence: "Nenhum outro e-mail desse envio",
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
