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
  change: (format) => ({
    Invoiced: ({ invoice: n }) => `Rechnung ${n}`,
    Cancelled: ({ invoice: n }) => `Rechnung ${n} storniert`,
    Paid: ({ invoice: n }) => `Zahlung zu Rechnung ${n}`,
    PaidBack: ({ invoice: n }) => `Erstattung zu Rechnung ${n}`,
    Reduced: ({ invoice: n }) => `Rechnung ${n} gemindert`,
    Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
  }),
};
