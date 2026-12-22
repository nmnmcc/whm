import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("fr");

export const home: CustomerTexts["home"] = {
  welcome: (company: string): string => `Bienvenue chez ${company}`,
  about: (company: string): string =>
    `Commandez chez ${company}, gérez vos services et obtenez de l’aide quand vous en avez besoin.`,
  hello: (name: string): string => `Bonjour ${name}`,
  waiting: {
    title: "En attente de votre part",
    nothing: "Vous n’avez rien à faire pour le moment.",
    pay: (amount: string): string => `${amount} à payer`,
    overdue: (day: string): string => `En retard depuis le ${day}`,
    partOverdue: (amount: string, day: string): string => `Dont ${amount} en retard depuis le ${day}`,
    domains: (n: Count): string =>
      plural(n, {
        one: "Un nom de domaine expire si vous ne le renouvelez pas",
        many: `${n.text} de noms de domaine expirent si vous ne les renouvelez pas`,
        other: `${n.text} noms de domaine expirent si vous ne les renouvelez pas`,
      }),
    until: (day: string): string => `Enregistré jusqu’au ${day}`,
    renew: "Renouveler",
    tickets: (n: Count): string =>
      plural(n, {
        one: "Nous avons répondu à votre demande",
        many: `Nous avons répondu à ${n.text} de demandes`,
        other: `Nous avons répondu à ${n.text} demandes`,
      }),
    read: "Lire la réponse",
    quotes: (n: Count): string =>
      plural(n, {
        one: "Un devis attend votre décision",
        many: `${n.text} de devis attendent votre décision`,
        other: `${n.text} devis attendent votre décision`,
      }),
    consider: "Voir le devis",
    ended: "Votre moyen de paiement a expiré",
    more: (n: Count): string => `et ${n.text} de plus`,
  },
  due: (day: string): string => `À payer le ${day}`,
  wasDue: (day: string): string => `Était à payer le ${day}`,
  allQuotes: "Tous les devis",
  validUntil: (day: string): string => `Valable jusqu’au ${day}`,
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
