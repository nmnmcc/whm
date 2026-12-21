import type { StaffTexts } from "../../en/staff/index.ts";

export const permissions: StaffTexts["permissions"] = {
  everything: "Tudo, agora e no futuro",
  nothing: "Nada ainda",
  areas: {
    customers: "Clientes",
    orders: "Pedidos",
    billing: "Cobrança",
    services: "Serviços e domínios",
    support: "Suporte",
    catalog: "Catálogo",
    content: "Conteúdo",
    reports: "Relatórios",
    settings: "Configurações",
    admins: "Contas de administrador",
    logs: "Registros",
    projects: "Projetos",
  },
  verbs: {
    look: "Ver",
    change: "Alterar",
    delete: "Excluir",
  },
  special: {
    "customers.close": "Encerrar contas",
    "customers.access": "Decidir quem pode entrar e quem recebe os e-mails",
    "customers.act": "Agir como o cliente na conta dele",
    "billing.refunds": "Reembolsar pagamentos",
    "services.passwords": "Ver e definir senhas e códigos de transferência, entrar nos painéis",
    "services.commands": "Dar ordens aos painéis e aos registradores",
    "projects.all": "Todos os projetos, não só os próprios",
    "projects.create": "Criar projetos",
    "projects.edit": "Editar projetos, seus vínculos e as horas de outras pessoas",
    "projects.bill": "Faturar horas trabalhadas",
    "settings.panels": "Login nos painéis dos servidores",
  },
  granted: (area: string, what: string) => `${area}: ${what}`,
};
