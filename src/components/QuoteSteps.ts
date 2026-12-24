/** The steps in which the work of a quote is done. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { QuoteStep } from "#domain/Quotes";

import { Table } from "./Table.ts";
import type { Wording } from "./Words.ts";

export const QuoteSteps = <M>(h: Html.H<M>, words: Wording, steps: ReadonlyArray<QuoteStep>) => {
  const { document } = words.messages;
  // Two steps may say the same, so that only their place tells them apart.
  const rows = Array.map(steps, (step, index) => ({ ...step, place: `${index}` }));
  return Table(h, words, {
    rows,
    key: ({ place }) => place,
    empty: { add: null },
    columns: [
      { name: document.step, cell: ({ name }) => name },
      { name: document.begins, cell: ({ begins }) => begins },
      { name: document.takes, cell: ({ takes }) => takes },
    ],
  });
};
