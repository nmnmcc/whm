/** How an amount for some days comes about, with its taxes: day by day of the cycles that it is a part of. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { Money } from "#domain/Money";
import type { Charged } from "#domain/Tax";
import type { CycleShare } from "#domain/Upgrades";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { sumsOf } from "#localization/Sums";

export interface Calculated {
  readonly name: string;
  readonly share: CycleShare;
  /** Whether it is paid back for days that are paid for. */
  readonly isBack?: boolean;
}

/** A sum as it would stand on an invoice. */
interface Invoiced {
  readonly subtotal: Money;
  readonly taxes: ReadonlyArray<Charged>;
  readonly taxInclusive: boolean;
  readonly due: Money;
}

export const Calculation = <M>(
  h: Html.H<M>,
  words: Wording,
  { sales: { change: own } }: StaffTexts,
  parts: ReadonlyArray<Calculated>,
  { due, subtotal, taxes, taxInclusive }: Invoiced,
) => {
  const { format, messages } = words;
  const { currency } = due;
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  const listed = Array.map(parts, ({ isBack = false, name, share: { amount, days, of, price } }) => ({
    name,
    // What is paid once is for no days.
    formula: of === 1 ? null : own.share(format.money(price), format.number(days), format.number(of)),
    amount: isBack ? Amount.negate(amount.amount) : amount.amount,
  }));
  // The rules of the operator may let less go back than the days are worth.
  const kept = Amount.subtract(
    (taxInclusive ? due : subtotal).amount,
    Amount.sumAll(Array.map(listed, ({ amount }) => amount)),
  );
  const rows = Array.map(
    kept === 0 ? listed : [...listed, { name: own.kept, formula: null, amount: kept }],
    (row, index) => ({ ...row, key: `${index}` }),
  );
  return Table(h, words, {
    rows,
    key: ({ key }) => key,
    empty: { add: null },
    columns: [
      { name: own.item, cell: ({ name }) => name },
      { name: own.formula, cell: ({ formula }) => formula },
      { name: messages.document.amount, cell: ({ amount }) => money(amount), isNumber: true },
    ],
    sums:
      due.amount < 0
        ? [{ label: own.credit, value: money(Amount.negate(due.amount)), isTotal: true }]
        : sumsOf({ currency, subtotal: subtotal.amount, taxes, taxInclusive, total: due.amount }, words),
  });
};
