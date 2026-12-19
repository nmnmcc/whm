/** Lists of things that have the same columns. The first column names the thing of each row. */
import { Array, Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Wording } from "./Words.ts";

export interface Column<A, C> {
  /** What the column is about. One with buttons has no name. */
  readonly name: string | null;
  readonly cell: (row: A) => C;
  /** Numbers stand at the end, so that their digits are below each other. */
  readonly isNumber?: boolean;
}

type Cell<M> = View.Children<M>[number];

export const Table = <M, A, const Cells extends ReadonlyArray<Cell<M>>>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  {
    columns,
    empty,
    key,
    rows,
  }: {
    readonly rows: ReadonlyArray<A>;
    readonly key: (row: A) => string;
    readonly columns: { readonly [Index in keyof Cells]: Column<A, Cells[Index]> };
    /** What is said when there are no rows. */
    readonly empty?: string;
  },
) => {
  const all: ReadonlyArray<Column<A, Cells[number]>> = columns;
  return Array.isReadonlyArrayEmpty(rows)
    ? h.p.class("empty").children(empty ?? common.nothing)
    : h.div.class("scroll").children(
        h.table.class("list").children(
          h.thead(
            h.tr(
              ...Array.map(all, ({ isNumber, name }, index) =>
                name === null
                  ? h.td.key(`${index}`)
                  : h.th
                      .key(`${index}`)
                      .attr("scope", "col")
                      .class(isNumber && "number")
                      .children(name),
              ),
            ),
          ),
          h.tbody(
            ...Array.map(rows, (row) =>
              h.tr.key(key(row)).children(
                ...Array.map(all, (column, index) =>
                  (index === 0 ? h.th.attr("scope", "row") : h.td)
                    .key(`${index}`)
                    .class(column.isNumber && "number")
                    .children(column.cell(row)),
                ),
              ),
            ),
          ),
        ),
      );
};

/** The page of a list after this one, if there is one. */
export const nextOf = <A extends { readonly id: string }>({
  entries,
  isLast,
}: {
  readonly entries: ReadonlyArray<A>;
  readonly isLast: boolean;
}): A["id"] | undefined =>
  isLast ? undefined : Option.getOrUndefined(Option.map(Array.last(entries), ({ id }) => id));
