/** The sums below the lines of invoices and quotes, the same in print and on a page. */
import { Array } from "effect";

import * as Amount from "#domain/Amount";
import type { InvoiceView } from "#domain/Invoices";
import type { Currency } from "#domain/Money";
import type { PaymentView } from "#domain/Payments";
import type { Charged } from "#domain/Tax";

import type { Messages } from "./Messages.ts";
import type { Words } from "./Words.ts";

type Wording = Pick<Words<Pick<Messages, "document">>, "format" | "messages">;

export interface Sum {
  readonly label: string;
  readonly value: string;
  /** Whether it is one of the sums that matter most. */
  readonly isTotal: boolean;
}

export interface Summed {
  readonly currency: Currency;
  readonly subtotal: Amount.Amount;
  readonly taxes: ReadonlyArray<Charged>;
  readonly taxInclusive: boolean;
  readonly total: Amount.Amount;
}

/** From the net amount to the sum to pay. */
export const sumsOf = (
  { currency, subtotal, taxes, taxInclusive, total }: Summed,
  { format, messages: { document } }: Wording,
): ReadonlyArray<Sum> => {
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  const charged = Array.map(taxes, ({ amount, base, name, rate }) => ({
    label: (taxInclusive ? document.taxIncluded : document.tax)(name, format.rate(rate), money(base)),
    value: money(amount),
    isTotal: false,
  }));
  const sum = { value: money(total), isTotal: true };
  if (Array.isReadonlyArrayEmpty(taxes)) return [{ label: document.total, ...sum }];
  return taxInclusive
    ? [{ label: document.gross, ...sum }, ...charged]
    : [{ label: document.net, value: money(subtotal), isTotal: false }, ...charged, { label: document.gross, ...sum }];
};

/**
 * What became of the sum to pay: what was paid, what the credit gave or got,
 * and what is left. Below that stands what the customer got back, which makes
 * nobody owe anything.
 */
export const settlementOf = (
  {
    credit,
    currency,
    paid,
    payments,
    status,
    total,
  }: Pick<InvoiceView, "credit" | "paid" | "status"> & {
    readonly currency: Currency;
    readonly payments: ReadonlyArray<Pick<PaymentView, "amount">>;
    readonly total: Amount.Amount;
  },
  { format, messages: { document } }: Wording,
): ReadonlyArray<Sum> => {
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  const row = (label: string, amount: Amount.Amount) =>
    amount === 0 ? [] : [{ label, value: money(amount), isTotal: false }];
  const refunded = Amount.sumAll(Array.map(payments, ({ amount }) => Amount.max(Amount.zero, Amount.negate(amount))));
  const left = Amount.subtract(total, Amount.sum(paid, credit));
  // Whatever an invoice that was paid does not hold any more went back, and what was no refund went to the credit.
  const isSettled = status === "paid" || status === "refunded";
  const credited = isSettled ? Amount.subtract(left, refunded) : Amount.zero;
  const used = Amount.sum(credit, credited);
  const settled = [
    ...row(document.paid, Amount.negate(Amount.sum(paid, refunded))),
    ...row(used < 0 ? document.toCredit : document.fromCredit, Amount.negate(used)),
  ];
  return [
    ...settled,
    // What is left is said as soon as something was paid, and until then it is the total.
    ...(status !== "cancelled" && Array.isReadonlyArrayNonEmpty(settled)
      ? [{ label: document.balance, value: money(isSettled ? Amount.zero : left), isTotal: true }]
      : []),
    ...row(document.refunded, refunded),
    ...row(document.toCredit, Amount.max(Amount.zero, credited)),
  ];
};
