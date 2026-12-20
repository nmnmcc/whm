import { Array, Struct } from "effect";

import { CreditReason } from "#domain/Credit";

import type { Messages } from "../../Messages.ts";
import { credit } from "./records.ts";

export const statement: Messages["statement"] = {
  title: "Kontoauszug",
  addressee: "Konto von",
  period: "Zeitraum",
  opening: "Anfangssaldo",
  closing: "Endsaldo",
  debit: "Soll",
  credit: "Haben",
  balance: "Saldo",
  inFavour: "Ein negativer Saldo ist Ihr Guthaben.",
  empty: "In diesem Zeitraum hat sich nichts geändert.",
  fee: (payment) => `Gebühr für Zahlung ${payment}`,
  change: (format) => {
    const names = (invoices: ReadonlyArray<{ readonly invoice: string }>) =>
      format.list(Array.map(invoices, Struct.get("invoice")));
    return {
      Invoiced: ({ invoice: n }) => `Rechnung ${n}`,
      Debited: ({ invoice: n, note }) => `Nachbelastung ${note} zu Rechnung ${n}`,
      Credited: ({ invoice: n, note }) => `Rechnungskorrektur ${note} zu Rechnung ${n}`,
      Paid: ({ invoices }) =>
        invoices.length === 0
          ? "Zahlung"
          : invoices.length === 1
            ? `Zahlung zu Rechnung ${names(invoices)}`
            : `Zahlung zu den Rechnungen ${names(invoices)}`,
      PaidBack: ({ invoices }) =>
        invoices.length === 0
          ? "Auszahlung an Sie"
          : invoices.length === 1
            ? `Erstattung zu Rechnung ${names(invoices)}`
            : `Erstattung zu den Rechnungen ${names(invoices)}`,
      Struck: ({ invoices }) =>
        invoices.length === 0
          ? "Zahlung storniert"
          : invoices.length === 1
            ? `Zahlung zu Rechnung ${names(invoices)} storniert`
            : `Zahlung zu den Rechnungen ${names(invoices)} storniert`,
      Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
    };
  },
};
