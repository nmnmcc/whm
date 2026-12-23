/** One of few that are compared by more than their names, such as by what they cost and how long they last. Each is a row. */
import type { Array } from "effect";
import type { Html } from "effect/ui/html";

import { type Column, Table } from "./Table.ts";
import type { Wording } from "./Words.ts";

export const RadioRows = <M, A extends string, Row extends { readonly value: A; readonly label: string }>(
  h: Html.H<M>,
  words: Wording,
  {
    columns,
    label,
    name,
    onPick,
    rows,
    value,
  }: {
    /** What is chosen, which is also what the column of the names is called. */
    readonly label: string;
    readonly name: string;
    readonly rows: Array.NonEmptyReadonlyArray<Row>;
    readonly value: A;
    readonly onPick: (value: A) => M;
    /** What else is known of each. */
    readonly columns: ReadonlyArray<Column<Row, string>>;
  },
) =>
  h.div.attrs({ role: "radiogroup", "aria-label": label }).children(
    Table(h, words, {
      rows,
      isFixed: true,
      key: (row) => row.value,
      columns: [
        {
          name: label,
          cell: (row) =>
            h.label.class("check check-row").children(
              h.input
                .attrs({ type: "radio", name, value: row.value })
                .checked(row.value === value)
                .on("change", () => onPick(row.value)),
              h.span.class("check-text").children(row.label),
            ),
        },
        ...columns,
      ],
    }),
  );
