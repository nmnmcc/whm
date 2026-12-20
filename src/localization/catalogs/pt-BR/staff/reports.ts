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
    net: (value: string) => `Receita líquida por mês em ${value}`,
    newCustomers: "Novos clientes por mês",
    orders: "Pedidos por mês",
  },
};
