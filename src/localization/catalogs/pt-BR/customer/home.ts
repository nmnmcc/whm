import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  title: "Visão geral",
  about: (company: string): string => `Produtos e suporte da ${company}`,
  websites: "Sites",
  websitesAndServices: "Sites e serviços",
  website: "Site",
  product: "Produto",
  plan: "Plano",
  space: "Espaço em disco",
  certificate: "Certificado",
  renewal: "Renovação",
  noWebsites: "Nenhum site",
  noTickets: "Nenhum chamado aberto",
  endsOn: (day: string) => `Termina em ${day}`,
  offers: "Produtos",
  allOffers: "Todos",
};
