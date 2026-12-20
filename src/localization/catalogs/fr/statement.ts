import { CreditReason } from "#domain/Credit";

import type { Messages } from "../../Messages.ts";
import { credit } from "./records.ts";

export const statement: Messages["statement"] = {
  title: "Relevé de compte",
  addressee: "Compte de",
  period: "Période",
  opening: "Solde d’ouverture",
  closing: "Solde de clôture",
  debit: "Débit",
  credit: "Crédit",
  balance: "Solde",
  inFavour: "Un solde négatif est en votre faveur.",
  empty: "Rien n’a changé pendant cette période.",
  change: (format) => ({
    Invoiced: ({ invoice: n }) => `Facture ${n}`,
    Cancelled: ({ invoice: n }) => `Facture ${n} annulée`,
    Paid: ({ invoice: n }) => `Paiement de la facture ${n}`,
    PaidBack: ({ invoice: n }) => `Remboursement de la facture ${n}`,
    Reduced: ({ invoice: n }) => `Facture ${n} réduite`,
    Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
  }),
};
