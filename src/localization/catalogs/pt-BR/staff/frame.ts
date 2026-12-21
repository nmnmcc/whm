import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    overview: "Visão geral",
    customers: "Clientes",
    sales: "Vendas",
    billing: "Cobrança",
    support: "Suporte",
    catalog: "Catálogo",
    setup: "Configuração",
    reports: "Relatórios",
  },
  /** The button that leads to whatever staff make every day. */
  create: "Novo",
  waiting: (count) => `Pendentes: ${count}`,
  closed: "As páginas dos clientes estão fechadas.",
};
