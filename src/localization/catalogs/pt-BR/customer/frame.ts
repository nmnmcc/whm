import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  areas: {
    services: "Serviços",
    domains: "Domínios",
    billing: "Cobrança",
    support: "Suporte",
    account: "Conta",
  },
  terms: "Termos de serviço",
  switchAccount: "Trocar de conta",
  privacy: "Política de privacidade",
  others: {
    title: "Serviços de outros fornecedores",
    text: (company: string, names: string) =>
      `${company} gostaria de usar ${names} nestas páginas. Esses serviços podem armazenar cookies e saber quais páginas você visita.`,
    allow: "Permitir",
    decline: "Recusar",
    choose: "Opções de privacidade",
  },
  closed: {
    title: "Voltamos já",
    text: "Estas páginas estão fechadas para manutenção. Volte mais tarde.",
    toOthers: "Só a equipe vê esta página no momento. As páginas dos clientes estão fechadas.",
  },
  issues: {
    since: (moment: string): string => `Desde ${moment}`,
    planned: (moment: string): string => `Previsto a partir de ${moment}`,
    close: (issue: string): string => `Fechar o aviso: ${issue}`,
  },
  unverified: "Confirme seu endereço de e-mail pelo link que enviamos a você.",
  sendAgain: "Enviar o link novamente",
  sent: "O link foi enviado.",
  stopActing: "Voltar ao cliente",
  acting: (staff: string, customer: string) =>
    `${staff} está agindo em nome de ${customer}. Tudo o que for feito aqui fica registrado como feito pela equipe.`,
};
