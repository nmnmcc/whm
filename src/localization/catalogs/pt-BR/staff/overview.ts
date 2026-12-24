import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const overview: StaffTexts["overview"] = {
  quiet: "Nada pendente",
  queue: {
    kind: "Tipo",
    subject: "Item",
    since: "Esperando desde",
    search: "Número, cliente ou domínio",
    today: "Até hoje",
    week: "Em 7 dias",
    everyone: "Todos",
    customers: (count) =>
      plural(count, {
        one: `${count.text} cliente`,
        many: `${count.text} de clientes`,
        other: `${count.text} clientes`,
      }),
    byCustomer: "Faturas vencidas por cliente",
    byOrder: "Verificar os pedidos um a um",
    allTodos: "Todas as tarefas",
    assign: "Atribuir",
    plan: "Alterar prazo",
    planHint: "Sem data: prazo próprio de cada item",
    finish: "Marcar como feito",
    finished: "Feito",
    action: "Ação",
    time: "Hora",
  },
  notices: {
    title: "Notificações",
    none: "Nenhuma menção",
    tick: (name) => `“${name}” está feito`,
  },
  online: {
    staff: "Equipe on-line",
    customers: "Clientes on-line",
    nobody: "Nenhum cliente nos últimos 15 minutos",
    seen: "Último acesso",
  },
  income: "Receita",
  today: "Hoje",
  month: "Este mês",
  year: "Este ano",
  compared: "Em relação a ontem, ao mês e ao ano passados até o mesmo momento",
  trend: "Pedidos e receita",
  steps: {
    day: "Dias",
    month: "Meses",
    year: "Anos",
  },
  ordersPer: {
    day: "Pedidos por dia",
    month: "Pedidos por mês",
    year: "Pedidos por ano",
  },
  incomePer: {
    day: (c) => `Receita por dia em ${c}`,
    month: (c) => `Receita por mês em ${c}`,
    year: (c) => `Receita por ano em ${c}`,
  },
  undrawn: "Nenhum dado",
  newRelease: {
    title: (version: string) => `wsctl ${version} disponível`,
    about: (running: string, day: string) => `Lançado em ${day}; instalado: ${running}`,
    whatIsNew: "Novidades",
  },
};
