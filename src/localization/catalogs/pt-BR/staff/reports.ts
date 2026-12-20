import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Dinheiro",
    customers: "Clientes e vendas",
    operations: "Operação",
    logs: "Registros",
    files: "Arquivos",
  },
  logs: {
    Activities: "Quem fez o quê, e quando.",
    ModuleCalls: "O que foi trocado com painéis, registradores e provedores de pagamento.",
    Mails: "Cada e-mail enviado, e se ele chegou.",
    IncomingMails: "Cada e-mail recebido, e o que aconteceu com ele.",
    Failures: "Tarefas que falharam e esperam por alguém.",
  },
  find: "Buscar um relatório",
  books: {
    about:
      "Os lançamentos dos dias escolhidos, para o seu contador: como diário que programas de contabilidade leem, e como lote de lançamentos para o DATEV.",
    notSetUp: "Ainda não está definida a conta de cada tipo de dinheiro.",
    setUp: "Definir as contas",
    journal: "Diário (CSV)",
    datev: "DATEV (CSV)",
    datevNotSetUp: "Para um arquivo DATEV, informe no mesmo lugar os números de consultor e de cliente.",
    datevTwoYears: "Um arquivo DATEV contém os dias de um só exercício fiscal. Escolha dias dentro de um exercício.",
    left: "O arquivo DATEV contém só o que foi lançado em euros, e nenhuma fatura com dois impostos. O diário contém tudo.",
  },
  exports: {
    about:
      "Seus clientes, domínios, faturas, serviços ou pagamentos como tabela para uma planilha, com as colunas e os filtros que você escolher.",
    empty: "Monte uma tabela com o que você precisa e baixe-a de novo quando quiser.",
    kind: "O que ela lista",
    kinds: {
      customers: "Clientes",
      domains: "Domínios",
      invoices: "Faturas",
      services: "Serviços",
      transactions: "Pagamentos e reembolsos",
    },
    columns: "Colunas",
    columnsHint: "O arquivo as traz na ordem em que aparecem aqui.",
    filters: "Filtros",
    filtersHint: (most: string) =>
      `O arquivo traz só as linhas que passam por todos os filtros. Pode haver até ${most}.`,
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
    amountHint: "Na moeda de cada linha.",
    download: "Baixar (CSV)",
  },
  present: (value: string) => `Em ${value}`,
  download: "Baixar como tabela (CSV)",
  incomplete: (value: string) => `Só as primeiras ${value} linhas são mostradas. O arquivo tem todas.`,
  chart: {
    role: "gráfico",
    legend: "O que é mostrado",
    inCurrency: (what: string, currency: string) => `${what} (${currency})`,
    largest: (value: string) => `Os ${value} maiores. A tabela traz todos.`,
  },
  empty: "Nada aconteceu nesse período.",
  change: {
    against: (period: string) => `em comparação com ${period}`,
    more: (share: string) => `${share} a mais`,
    less: (share: string) => `${share} a menos`,
    same: "Como antes",
    fromNothing: "Nada antes",
  },
};
