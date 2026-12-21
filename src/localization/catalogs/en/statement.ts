import { Array, Struct } from "effect";

import { CreditReason } from "#domain/Credit";
import type { Taken } from "#domain/Payments";

import type { Messages } from "../../Messages.ts";
import { credit } from "./records.ts";

export const statement: Messages["statement"] = {
  title: "Statement of account",
  addressee: "Account of",
  period: "Period",
  opening: "Opening balance",
  closing: "Closing balance",
  debit: "Debit",
  credit: "Credit",
  balance: "Balance",
  inFavour: "A negative balance is in your favour.",
  empty: "Nothing changed in this period.",
  fee: (payment) => `Fee for payment ${payment}`,
  change: (format) => {
    const names = (invoices: ReadonlyArray<{ readonly invoice: string }>) =>
      format.list(Array.map(invoices, Struct.get("invoice")));
    // What the payment provider took in another currency stands beside what it settled.
    const rated = (taken: Taken | undefined, text: string) =>
      taken === undefined
        ? text
        : `${text} (${format.money(taken.amount)} at a rate of ${format.exchangeRate(taken.rate)})`;
    return {
      Invoiced: ({ invoice: n }) => `Invoice ${n}`,
      Debited: ({ invoice: n, note }) => `Debit note ${note} for invoice ${n}`,
      Credited: ({ invoice: n, note }) => `Credit note ${note} for invoice ${n}`,
      Paid: ({ invoices, taken }) =>
        rated(
          taken,
          invoices.length === 0
            ? "Payment"
            : invoices.length === 1
              ? `Payment for invoice ${names(invoices)}`
              : `Payment for invoices ${names(invoices)}`,
        ),
      PaidBack: ({ invoices, taken }) =>
        rated(
          taken,
          invoices.length === 0
            ? "Paid back to you"
            : invoices.length === 1
              ? `Refund for invoice ${names(invoices)}`
              : `Refund for invoices ${names(invoices)}`,
        ),
      Struck: ({ invoices, taken }) =>
        rated(
          taken,
          invoices.length === 0
            ? "Payment reversed"
            : invoices.length === 1
              ? `Payment for invoice ${names(invoices)} reversed`
              : `Payment for invoices ${names(invoices)} reversed`,
        ),
      Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
    };
  },
};
