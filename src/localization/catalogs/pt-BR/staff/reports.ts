import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Dinheiro",
    customers: "Clientes e vendas",
    operations: "Operação",
    logs: "Registros",
  },
  logs: {
    Health: "O que precisa de atenção e onde o wsctl é executado.",
    DailyWork: "O que as tarefas diárias fizeram a cada dia e se foram executadas no horário.",
    Activities: "Quem fez o quê, e quando.",
    ModuleCalls: "O que foi trocado com painéis, registradores e provedores de pagamento.",
    Mails: "Cada e-mail enviado, e se ele chegou.",
    IncomingMails: "Cada e-mail recebido, e o que aconteceu com ele.",
    Failures: "Tarefas que falharam e esperam por alguém.",
  },
  find: "Buscar um relatório",
  from: "De",
  until: "Até",
  present: (value: string) => `Em ${value}`,
  download: "Baixar como tabela (CSV)",
  incomplete: (value: string) => `Só as primeiras ${value} linhas são mostradas. O arquivo tem todas.`,
  chart: {
    role: "gráfico",
    legend: "O que é mostrado",
    inCurrency: (what: string, currency: string) => `${what} (${currency})`,
    largest: (value: string) => `Os ${value} maiores. A tabela traz todos.`,
  },
  span: "Período",
  spans: {
    this_month: "Este mês",
    last_month: "Mês passado",
    this_quarter: "Este trimestre",
    this_year: "Este ano",
    twelve_months: "Últimos 12 meses",
  },
  byDays: "Escolher os dias",
  empty: "Nada aconteceu nesse período.",
  change: {
    against: (period: string) => `em comparação com ${period}`,
    more: (share: string) => `${share} a mais`,
    less: (share: string) => `${share} a menos`,
    same: "Como antes",
    fromNothing: "Nada antes",
  },
};
