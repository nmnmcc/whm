/** What a quote offers, line by line, with the sums below. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { Amount } from "#domain/Amount";
import type { QuoteView } from "#domain/Quotes";
import { depositOf, sumsOf } from "#localization/Sums";

import { Table } from "./Table.ts";
import type { Wording } from "./Words.ts";

export const QuoteLines = <M>(h: Html.H<M>, words: Wording, quote: QuoteView) => {
  const { format, messages } = words;
  const { document } = messages;
  const money = (amount: Amount) => format.money({ amount, currency: quote.currency });
  // Two lines may say the same, so that only their place tells them apart.
  const rows = Array.map(quote.lines, (line, index) => ({ ...line, place: `${index}` }));
  return Table(h, words, {
    rows,
    key: ({ place }) => place,
    empty: { add: null },
    columns: [
      {
        name: document.description,
        cell: ({ description, details }) =>
          h.div(description, details !== "" && h.div.class("faint small written").children(details)),
      },
      { name: document.quantity, cell: ({ quantity }) => format.number(quantity), isNumber: true, needsName: true },
      { name: document.unitPrice, cell: ({ unitPrice }) => money(unitPrice), isNumber: true, needsName: true },
      {
        name: document.discount,
        cell: ({ discount }) => (discount === 0 ? null : format.rate(discount)),
        isNumber: true,
        needsName: true,
      },
      { name: document.amount, cell: ({ amount }) => money(amount), isNumber: true },
    ],
    sums: [...sumsOf(quote, words), ...depositOf(quote, words)],
  });
};
