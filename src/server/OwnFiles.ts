/** The lists of a customer as files for a spreadsheet, in the words of whoever asks. */
import { Array, Effect, Stream } from "effect";

import type { CustomerSession } from "#domain/Access";
import type { Cell } from "#domain/Reports";

import { encode } from "./Csv.ts";
import * as Modules from "./Modules.ts";
import { Office } from "./Operation.ts";
import { type Wording, wordingFor } from "./Wording.ts";

/** A row has a cell for each of the columns, whose names are those of the reports. */
export const table = Effect.fn("OwnFiles.table")(function* <
  const Column extends keyof Wording["messages"]["report"]["column"],
>(
  session: CustomerSession,
  name: string,
  columns: ReadonlyArray<Column>,
  rowsIn: (wording: Wording) => ReadonlyArray<Readonly<Record<Column, Cell>>>,
) {
  const { settings, today } = yield* Office;
  const wording = wordingFor(session, settings);
  return {
    name: `${name}-${today}.csv`,
    type: "text/csv; charset=utf-8",
    content: encode(
      Array.map(columns, (column) => wording.messages.report.column[column]),
      Stream.fromIterable(Array.map(rowsIn(wording), (cells) => Array.map(columns, (column) => cells[column]))),
      wording,
      yield* Modules.namedOpenly,
    ),
  };
});
