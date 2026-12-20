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
  privacy: "Política de privacidade",
  unverified: "Confirme seu endereço de e-mail pelo link que enviamos a você.",
  sendAgain: "Enviar o link novamente",
  sent: "O link foi enviado.",
  stopActing: "Voltar ao cliente",
  acting: (staff: string, customer: string) =>
    `${staff} está agindo em nome de ${customer}. Tudo o que for feito aqui fica registrado como feito pela equipe.`,
};
