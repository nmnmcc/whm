import type { StaffTexts } from "../../en/staff/index.ts";

export const overview: StaffTexts["overview"] = {
  waiting: "Esperando alguém",
  quiet: "Nada está esperando. Aproveite a calma.",
  orders: "Pedidos para verificar",
  tickets: "Chamados para responder",
  cancellations: "Pedidos de cancelamento",
  services: "Serviços ainda não criados",
  failures: "Tarefas com falha",
  invoices: "Faturas em atraso",
  running: "O que está ativo",
  activeServices: "Serviços ativos",
  activeDomains: "Domínios ativos",
  activeCustomers: "Clientes ativos",
  income: "Receita",
  today: "Hoje",
  month: "Este mês",
  newRelease: {
    title: (version: string) => `O wsctl ${version} foi lançado`,
    about: (running: string, day: string) =>
      `Lançado em ${day}. Esta instalação usa a versão ${running}. Quem a opera faz a atualização, como o manual (em inglês) explica em “Updates”.`,
    whatIsNew: "O que há de novo",
  },
};
