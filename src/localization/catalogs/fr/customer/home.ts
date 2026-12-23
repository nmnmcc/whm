import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("fr");

export const home: CustomerTexts["home"] = {
  about: (company: string): string => `Produits et assistance de ${company}`,
  waiting: {
    title: "À traiter",
    pay: (amount: string): string => `${amount} à payer`,
    overdue: (day: string): string => `En retard depuis le ${day}`,
    partOverdue: (amount: string, day: string): string => `Dont ${amount} en retard depuis le ${day}`,
    domains: (n: Count): string =>
      plural(n, {
        one: `${n.text} nom de domaine expire`,
        many: `${n.text} de noms de domaine expirent`,
        other: `${n.text} noms de domaine expirent`,
      }),
    until: (day: string): string => `Enregistré jusqu’au ${day}`,
    renew: "Renouveler",
    tickets: (n: Count): string =>
      plural(n, {
        one: `Réponse à ${n.text} demande`,
        many: `Réponses à ${n.text} de demandes`,
        other: `Réponses à ${n.text} demandes`,
      }),
    read: "Lire",
    quotes: (n: Count): string =>
      plural(n, {
        one: `${n.text} devis en attente`,
        many: `${n.text} de devis en attente`,
        other: `${n.text} devis en attente`,
      }),
    consider: "Lire",
    ended: "Moyen de paiement expiré",
    more: (n: Count): string => `et ${n.text} de plus`,
  },
  due: (day: string): string => `À payer le ${day}`,
  wasDue: (day: string): string => `Était à payer le ${day}`,
  allQuotes: "Tous les devis",
  validUntil: (day: string): string => `Valable jusqu’au ${day}`,
  allServices: "Tous les services",
  allTickets: "Toutes les demandes",
  offers: "Produits",
  allOffers: "Tous",
};
