import type { StaffTexts } from "../../en/staff/index.ts";

export const frame: StaffTexts["frame"] = {
  consequences: {
    mails: "E-mails",
    suspension: (service: string) => `Suspensão de ${service}`,
    never: "Sem suspensão",
  },
  related: "Relacionados",
  areas: {
    overview: "Painel",
    customers: "Clientes",
    sales: "Vendas",
    billing: "Faturamento",
    support: "Suporte",
    catalog: "Produtos",
    operations: "Operação",
    reports: "Relatórios",
    setup: "Configurações",
  },
  groups: {
    notes: "Notas",
    mailing: "Envios em massa",
    changes: "Alterações e cancelamentos",
    payments: "Pagamentos",
    balances: "Créditos e correções",
    files: "Arquivos",
    extras: "Opções e adicionais",
    health: "Estado",
    work: "Tarefas automáticas",
    records: "Registros",
  },
  keys: {
    title: "Atalhos de teclado",
    list: "Listas",
    everywhere: "Em todas as páginas",
    jumps: "Ir para",
    next: "Próxima linha",
    previous: "Linha anterior",
    open: "Abrir",
    tick: "Selecionar",
    ends: "Primeira, última linha",
    send: "Salvar, enviar",
    control: "Ctrl",
  },
  /** The button that leads to whatever staff make every day. */
  create: "Novo",
  nouns: {
    todo: "Tarefa",
    event: "Evento",
    note: "Nota",
  },
  forbidden: {
    needed: "Permissão necessária",
    address: "Endereço",
  },
  waiting: (count) => `Pendentes: ${count}`,
  closed: "Páginas dos clientes fechadas",
};
