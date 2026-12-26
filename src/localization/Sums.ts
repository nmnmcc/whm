/** The sums below the lines of invoices and quotes, the same in print and on a page. */
import { Array, pipe, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CorrectionView } from "#domain/Corrections";
import type { Printed } from "#domain/CustomFields";
import type { InvoiceView, JointPaymentView } from "#domain/Invoices";
import type { Currency } from "#domain/Money";
import type { PaymentView } from "#domain/Payments";
import type { QuoteView } from "#domain/Quotes";
import type { Shares } from "#domain/Tax";

import { counted } from "./Counted.ts";
import type { Messages } from "./Messages.ts";
import { printedLines } from "./Shown.ts";
import type { Words } from "./Words.ts";

type Wording = Pick<Words<Pick<Messages, "document" | "vocabulary">>, "format" | "messages">;

interface Shown {
  readonly description: string;
  readonly fields: ReadonlyArray<Printed>;
  readonly amount: Amount.Amount;
  readonly taxable: boolean;
}

/** What a line says of what is billed: its description, and below it the custom fields that are printed. */
export const linesOf = (
  { description, fields }: Pick<Shown, "description" | "fields">,
  wording: Words<Pick<Messages, "document">>,
): string => Array.join([description, ...printedLines(wording, fields)], "\n");

/** The lines of an invoice as its readers see them: those that are alike as one, if it is written so. */
export const shown = <L extends Shown>(
  { groupsLines }: { readonly groupsLines: boolean },
  lines: ReadonlyArray<L>,
  wording: Words<Pick<Messages, "document">>,
): ReadonlyArray<L> =>
  groupsLines
    ? pipe(
        lines,
        Array.groupBy((line) => `${line.amount} ${line.taxable} ${linesOf(line, wording)}`),
        Record.values,
        Array.map((alike) =>
          alike.length === 1
            ? alike[0]
            : {
                ...alike[0],
                description: counted(wording, alike[0].description, alike.length),
                amount: Amount.sumAll(Array.map(alike, Struct.get("amount"))),
              },
        ),
      )
    : lines;

export interface Sum {
  readonly label: string;
  readonly value: string;
  /** Whether it is one of the sums that matter most. */
  readonly isTotal: boolean;
}

export interface Summed extends Shares {
  readonly currency: Currency;
  readonly total: Amount.Amount;
}

/** The taxes that are a part of a sum, or that come on top of it. */
export const taxesOf = (
  { currency, taxes, taxInclusive }: Pick<Summed, "currency" | "taxes" | "taxInclusive">,
  { format, messages: { document } }: Wording,
): ReadonlyArray<Sum> => {
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  return Array.map(taxes, ({ amount, base, name, rate }) => ({
    label: (taxInclusive ? document.taxIncluded : document.tax)(name, format.rate(rate), money(base)),
    value: money(amount),
    isTotal: false,
  }));
};

/** From the net amount to the sum to pay. */
export const sumsOf = (summed: Summed, wording: Wording): ReadonlyArray<Sum> => {
  const { currency, subtotal, taxes, taxInclusive, total } = summed;
  const { document } = wording.messages;
  const money = (amount: Amount.Amount) => wording.format.money({ amount, currency });
  const charged = taxesOf(summed, wording);
  const sum = { value: money(total), isTotal: true };
  if (Array.isReadonlyArrayEmpty(taxes)) return [{ label: document.total, ...sum }];
  return taxInclusive
    ? [{ label: document.gross, ...sum }, ...charged]
    : [{ label: document.net, value: money(subtotal), isTotal: false }, ...charged, { label: document.gross, ...sum }];
};

/** What is left to pay of several invoices, with its taxes if they are known. */
export const owedOf = (
  { balance: { amount: total, currency }, shares }: Pick<JointPaymentView, "balance" | "shares">,
  wording: Wording,
): ReadonlyArray<Sum> =>
  shares === null
    ? [
        {
          label: wording.messages.document.balance,
          value: wording.format.money({ amount: total, currency }),
          isTotal: true,
        },
      ]
    : sumsOf({ ...shares, currency, total }, wording);

/** Which part of a quote is due at once, and which one later. */
export const depositOf = (
  { currency, deposit }: Pick<QuoteView, "currency" | "deposit">,
  { format, messages: { document } }: Wording,
): ReadonlyArray<Sum> => {
  if (deposit === null) return [];
  const row = (label: string, amount: Amount.Amount) => ({
    label,
    value: format.money({ amount, currency }),
    isTotal: false,
  });
  return [
    row(document.deposit(format.rate(deposit.share)), deposit.now),
    row(document.rest(format.count(deposit.restAfter)), deposit.rest),
  ];
};

/**
 * What became of the sum to pay: what corrected it, what was paid and went
 * back, what the credit gave or got, and what is left.
 */
export const settlementOf = (
  {
    corrections,
    credit,
    currency,
    paid,
    payments,
    status,
    total,
  }: Pick<InvoiceView, "credit" | "paid" | "status"> & {
    readonly corrections: ReadonlyArray<Pick<CorrectionView, "kind" | "number" | "total">>;
    readonly currency: Currency;
    readonly total: Amount.Amount;
    readonly payments: ReadonlyArray<Pick<PaymentView, "amount" | "kind">>;
  },
  { format, messages: { document, vocabulary } }: Wording,
): ReadonlyArray<Sum> => {
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  const row = (label: string, amount: Amount.Amount) =>
    amount === 0 ? [] : [{ label, value: money(amount), isTotal: false }];
  // What was taken out of the books was never paid, so that it is no refund.
  const refunded = pipe(
    payments,
    Array.filter(({ kind }) => kind === "refund"),
    Array.map(({ amount }) => Amount.negate(amount)),
    Amount.sumAll,
  );
  const changes = Array.map(corrections, ({ kind, number, total: amount }) => ({
    label: document.numbered(vocabulary.documentKind[kind], number),
    amount: kind === "credit_note" ? Amount.negate(amount) : amount,
  }));
  const payable = Amount.sum(total, Amount.sumAll(Array.map(changes, ({ amount }) => amount)));
  const left = Amount.subtract(payable, Amount.sum(paid, credit));
  // What a paid invoice does not hold is what it sold as credit.
  const used = status === "paid" ? Amount.sum(credit, left) : credit;
  const rows = [
    ...Array.flatMap(changes, ({ amount, label }) => row(label, amount)),
    ...row(document.paid, Amount.negate(Amount.sum(paid, refunded))),
    ...row(document.refunded, refunded),
    ...row(used < 0 ? document.toCredit : document.fromCredit, Amount.negate(used)),
  ];
  // What is left is said as soon as something was paid or corrected, and until then it is the total.
  return Array.isReadonlyArrayEmpty(rows) || status === "cancelled"
    ? rows
    : [...rows, { label: document.balance, value: money(status === "unpaid" ? left : Amount.zero), isTotal: true }];
};
