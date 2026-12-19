import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  welcome: (company: string): string => `Bienvenue chez ${company}`,
  about: (company: string): string =>
    `Commandez chez ${company}, gérez vos services et obtenez de l’aide quand vous en avez besoin.`,
  hello: (name: string): string => `Bonjour ${name}`,
  issues: "Incidents et maintenance",
  unpaid: "À payer",
  allInvoices: "Toutes les factures",
  allPaid: "Tout est payé.",
  due: (day: string): string => `À payer le ${day}`,
  wasDue: (day: string): string => `Était à payer le ${day}`,
  quotes: "Devis pour vous",
  allQuotes: "Tous les devis",
  validUntil: (day: string): string => `Valable jusqu’au ${day}`,
  ending: "Noms de domaine qui expirent bientôt",
  allDomains: "Tous les noms de domaine",
  allServices: "Tous les services",
  noServices: "Vous n’avez pas encore de service. Vous en trouverez dans la boutique.",
  allTickets: "Toutes les demandes",
  noTickets: "Vous ne nous avez encore rien demandé.",
  offers: "Ce que nous proposons",
  allOffers: "Tous les produits et prix",
  questions: "Des questions ?",
  helping: "L’aide contient beaucoup de réponses. Si la vôtre n’y est pas, écrivez-nous.",
  helpOnly: "L’aide contient beaucoup de réponses.",
};
