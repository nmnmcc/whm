import { CreditReason } from "#domain/Credit";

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
  change: (format) => ({
    Invoiced: ({ invoice: n }) => `Invoice ${n}`,
    Cancelled: ({ invoice: n }) => `Invoice ${n} cancelled`,
    Paid: ({ invoice: n }) => `Payment for invoice ${n}`,
    PaidBack: ({ invoice: n }) => `Refund for invoice ${n}`,
    Reduced: ({ invoice: n }) => `Invoice ${n} reduced`,
    Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
  }),
};
