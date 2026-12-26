/** How each kind of document is numbered, as staff see and change it. `Numbers.ts` gives the numbers. */
import { count, eq, isNotNull } from "drizzle-orm";
import { Array, Effect, Option } from "effect";

import type * as Numbering from "#domain/Numbering";
import { usualSeries } from "#domain/Settings";
import { DocumentKind } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Numbers from "./Numbers.ts";
import { Office } from "./Operation.ts";
import * as Settings from "./Settings.ts";

/** How many documents of each kind there are. */
const issued = Effect.gen(function* () {
  const { read } = yield* Database;
  const [invoices, proformas, kinds] = yield* Effect.all(
    [
      read.$count(tables.invoices, eq(tables.invoices.isFinal, true)),
      read.$count(tables.invoices, isNotNull(tables.invoices.proforma)),
      read
        .select({ kind: tables.corrections.kind, count: count() })
        .from(tables.corrections)
        .groupBy(tables.corrections.kind),
    ],
    { concurrency: "unbounded" },
  );
  const ofKind = (wanted: DocumentKind) =>
    Option.match(
      Array.findFirst(kinds, ({ kind }) => kind === wanted),
      { onNone: () => 0, onSome: (found) => found.count },
    );
  return {
    invoice: invoices,
    proforma: proformas,
    credit_note: ofKind("credit_note"),
    debit_note: ofKind("debit_note"),
  } satisfies Record<DocumentKind, number>;
});

/** How each kind of document is numbered, those as well that would only get numbers of their own. */
export const all = Effect.fn("Sequences.all")(function* () {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const [found, counts] = yield* Effect.all([read.select().from(tables.counters), issued], {
    concurrency: "unbounded",
  });
  return yield* Effect.forEach(DocumentKind.literals, (document) =>
    Effect.map(Numbers.counterOf(found, document), (counter): Numbering.SeriesView => {
      const own = Numbers.seriesOf(settings, document);
      const series = own ?? usualSeries[document];
      return {
        document,
        isOwn: own !== null,
        series,
        ...Numbers.after(counter, series, today),
        issued: counts[document],
      };
    }),
  );
});

/** Gives a kind of document numbers of its own, or has those that it has go on in another way. */
export const edit = Effect.fn("Sequences.edit")(function* (
  document: DocumentKind,
  { next, ...series }: Numbering.SeriesInput,
) {
  yield* Settings.save({ [Numbers.ruleOf[document]]: series });
  yield* Numbers.advance(document, series, next);
});

/** Has corrections count on with the invoices, or no proformas made any more. */
export const stop = Effect.fn("Sequences.stop")(function* (document: typeof Numbering.Optional.Type) {
  yield* Settings.save({ [Numbers.ruleOf[document]]: null });
});
