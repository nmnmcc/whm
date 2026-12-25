import type { StaffTexts } from "../../en/staff/index.ts";

export const entrance: StaffTexts["entrance"] = {
  installation: {
    administrator: "Administração",
    company: "Empresa",
    pagesIn: "Idioma da administração",
    vat: "IVA",
    noVat: "Nenhum",
    setUp: "Configurar",
    left: (time) => `O link expira em ${time}`,
    expired: "Link expirado",
    unknown: "Link inválido",
    isDone: "O wsctl está configurado",
    since: "Expirou",
    next: "Novo link",
    hourly: "Log do servidor, a cada hora",
    log: "Log com Docker",
  },
  joining: {
    madeBy: "Criada por",
    role: "Função",
    until: "Válida até",
    withAuthenticator: "Senha e aplicativo autenticador",
    accept: "Aceitar",
  },
};
