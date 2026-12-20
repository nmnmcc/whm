import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Dinheiro",
    customers: "Clientes e vendas",
    operations: "Operação",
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
