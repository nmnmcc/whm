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
    permissions: "Pedidos de permissões",
    assign: "Atribuir",
    plan: "Alterar prazo",
    planHint: "Sem data: prazo próprio de cada item",
    finish: "Marcar como feito",
    finished: "Feito",
    look: { label: "Exibição", list: "Lista", beside: "Lista com prévia" },
    open: "Abrir",
    back: "Tudo o que está pendente",
    gone: "Não está mais pendente",
    action: "Ação",
    time: "Hora",
  },
  notices: {
    title: "Notificações",
    none: "Nenhuma notificação",
    mentions: "Menções",
    watched: "Acompanhados",
    system: "Sistema",
    unread: "Não lida",
    numbered: (kind, number) => `${kind} ${number}`,
    said: (who, what) => `${who}: ${what}`,
    dailyWork: (day) => `Tarefas diárias, ${day}`,
    settings: "Configurações de notificações",
    watch: "Acompanhar",
    unwatch: "Deixar de acompanhar",
  },
  online: {
    staff: "Equipe on-line",
    customers: "Clientes on-line",
    nobody: "Nenhum cliente nos últimos 15 minutos",
    seen: "Último acesso",
  },
  newRelease: {
    title: (version: string) => `wsctl ${version} disponível`,
    about: (running: string, day: string) => `Lançado em ${day}; instalado: ${running}`,
    whatIsNew: "Novidades",
  },
};
