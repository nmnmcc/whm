import { CreditReason } from "#domain/Credit";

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
  change: (format) => ({
    Invoiced: ({ invoice: n }) => `Fatura ${n}`,
    Cancelled: ({ invoice: n }) => `Fatura ${n} cancelada`,
    Paid: ({ invoice: n }) => `Pagamento da fatura ${n}`,
    PaidBack: ({ invoice: n }) => `Reembolso da fatura ${n}`,
    Reduced: ({ invoice: n }) => `Fatura ${n} reduzida`,
    Granted: ({ reason }) => CreditReason.match(reason, credit(format)),
  }),
};
