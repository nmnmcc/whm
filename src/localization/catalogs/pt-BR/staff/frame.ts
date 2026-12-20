import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  areas: {
    customers: "Clientes",
    sales: "Vendas",
    billing: "Cobrança",
    support: "Suporte",
    content: "Conteúdo",
    catalog: "Catálogo",
    setup: "Configuração",
    reports: "Relatórios",
    logs: "Registros",
  },
  /** The button that leads to whatever staff make every day. */
  create: "Novo",
  waiting: (count) => `Pendentes: ${count}`,
};
