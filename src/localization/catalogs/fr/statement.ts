import { Array, Struct } from "effect";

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
  fee: (payment) => `Frais sur le paiement ${payment}`,
  change: (format) => {
    const names = (invoices: ReadonlyArray<{ readonly invoice: string }>) =>
      format.list(Array.map(invoices, Struct.get("invoice")));
    return {
      Invoiced: ({ invoice: n }) => `Facture ${n}`,
      Debited: ({ invoice: n, note }) => `Note de débit ${note} sur la facture ${n}`,
      Credited: ({ invoice: n, note }) => `Avoir ${note} sur la facture ${n}`,
      Paid: ({ invoices }) =>
        invoices.length === 0
          ? "Paiement"
          : invoices.length === 1
            ? `Paiement de la facture ${names(invoices)}`
            : `Paiement des factures ${names(invoices)}`,
      PaidBack: ({ invoices }) =>
        invoices.length === 0
          ? "Versement en votre faveur"
          : invoices.length === 1
            ? `Remboursement de la facture ${names(invoices)}`
            : `Remboursement des factures ${names(invoices)}`,
      Struck: ({ invoices }) =>
        invoices.length === 0
          ? "Paiement annulé"
          : invoices.length === 1
            ? `Paiement de la facture ${names(invoices)} annulé`
            : `Paiement des factures ${names(invoices)} annulé`,
      Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
    };
  },
};
