/** A statement of account as both sides show it: what was owed, each change with what is owed after it, and the end. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import * as Amount from "#domain/Amount";
import type { InvoiceId } from "#domain/Ids";
import { Change, invoiceOf, type Statement } from "#domain/Statements";

import { Figures } from "./Record.ts";
import { Day } from "./Show.ts";
import { Table } from "./Table.ts";
import type { Wording } from "./Words.ts";

export const StatementTable = <M>(
  h: Html.H<M>,
  words: Wording,
  { closing, lines, opening }: Statement,
  /** Where an invoice is shown to the reader. */
  invoiceHref: (id: InvoiceId) => string,
) => {
  const { format, messages } = words;
  const { statement: own } = messages;
  const said = own.change(format);
  const money = (amount: Amount.Amount) => (amount <= 0 ? "" : format.money({ ...closing, amount }));
  const rows = Array.map(lines, (line, index) => ({ ...line, index }));
  const sum = (part: (amount: Amount.Amount) => Amount.Amount) =>
    format.money({ ...closing, amount: Amount.sumAll(Array.map(lines, ({ amount: { amount } }) => part(amount))) });
  return h.div.class("stack").children(
    Figures(h, [
      [own.opening, format.money(opening)],
      [own.debit, sum((amount) => Amount.max(Amount.zero, amount))],
      [own.credit, sum((amount) => Amount.max(Amount.zero, Amount.negate(amount)))],
      [own.closing, format.money(closing)],
    ]),
    Table(h, words, {
      rows,
      key: ({ index }) => `${index}`,
      empty: { text: own.empty, add: null },
      columns: [
        {
          name: messages.document.description,
          cell: ({ change }) => {
            const invoice = invoiceOf(change);
            const text = Change.match(change, said);
            return invoice === null ? text : h.a.attr("href", invoiceHref(invoice)).children(text);
          },
        },
        { name: messages.document.day, cell: ({ day }) => Day(h, words, day) },
        { name: own.debit, isNumber: true, cell: ({ amount }) => money(amount.amount) },
        {
          name: own.credit,
          isNumber: true,
          cell: ({ amount }) => money(Amount.negate(amount.amount)),
        },
        { name: own.balance, isNumber: true, cell: ({ balance }) => format.money(balance) },
      ],
    }),
    closing.amount < 0 && h.p.class("faint small").children(own.inFavour),
  );
};
