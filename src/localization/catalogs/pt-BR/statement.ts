import { Array, Struct } from "effect";

import { CreditReason } from "#domain/Credit";
import type { Taken } from "#domain/Payments";

import type { Messages } from "../../Messages.ts";
import { credit } from "./records.ts";

export const statement: Messages["statement"] = {
  title: "Extrato da conta",
  addressee: "Conta de",
  period: "Período",
  opening: "Saldo inicial",
  closing: "Saldo final",
  debit: "Débito",
  credit: "Crédito",
  balance: "Saldo",
  inFavour: "Um saldo negativo é a seu favor.",
  empty: "Nada mudou neste período.",
  fee: (payment) => `Taxa sobre o pagamento ${payment}`,
  change: (format) => {
    const names = (invoices: ReadonlyArray<{ readonly invoice: string }>) =>
      format.list(Array.map(invoices, Struct.get("invoice")));
    // What the payment provider took in another currency stands beside what it settled.
    const rated = (taken: Taken | undefined, text: string) =>
      taken === undefined
        ? text
        : `${text} (${format.money(taken.amount)} à taxa de ${format.exchangeRate(taken.rate)})`;
    return {
      Invoiced: ({ invoice: n }) => `Fatura ${n}`,
      Debited: ({ invoice: n, note }) => `Nota de débito ${note} da fatura ${n}`,
      Credited: ({ invoice: n, note }) => `Nota de crédito ${note} da fatura ${n}`,
      Paid: ({ invoices, taken }) =>
        rated(
          taken,
          invoices.length === 0
            ? "Pagamento"
            : invoices.length === 1
              ? `Pagamento da fatura ${names(invoices)}`
              : `Pagamento das faturas ${names(invoices)}`,
        ),
      PaidBack: ({ invoices, taken }) =>
        rated(
          taken,
          invoices.length === 0
            ? "Valor devolvido a você"
            : invoices.length === 1
              ? `Reembolso da fatura ${names(invoices)}`
              : `Reembolso das faturas ${names(invoices)}`,
        ),
      Struck: ({ invoices, taken }) =>
        rated(
          taken,
          invoices.length === 0
            ? "Pagamento estornado"
            : invoices.length === 1
              ? `Pagamento da fatura ${names(invoices)} estornado`
              : `Pagamento das faturas ${names(invoices)} estornado`,
        ),
      Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
    };
  },
};
