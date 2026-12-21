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
    "billing.disputes": "Ver pagamentos contestados",
    "billing.disputes.answer": "Responder a disputas com comprovantes",
    "billing.disputes.close": "Desistir de disputas",
    "billing.balances": "Ver os saldos nos provedores de pagamento",
    "services.passwords": "Ver e definir senhas e códigos de transferência, entrar nos painéis",
    "services.commands": "Dar ordens aos painéis e aos registradores",
  },
  granted: (area: string, what: string) => `${area}: ${what}`,
};
