/** Lists of things that have the same columns. The first column names the thing of each row. */
import { Array, Equal, Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Sum } from "#localization/Sums";

import { BareCheck } from "./Control.ts";
import { Empty, type Nothing } from "./Show.ts";
import type { Wording } from "./Words.ts";

export interface Column<A, C> {
  /** What the column is about. One with buttons has no name. */
  readonly name: string | null;
  readonly cell: (row: A) => C;
  /** Numbers stand at the end, so that their digits are below each other. */
  readonly isNumber?: boolean;
  /** A few words that stay in one line, such as a state. What is longer beside them gives way. */
  readonly isShort?: boolean;
}

type Cell<M> = View.Children<M>[number];

/** A box before each row, and one above them for all. */
export interface Choosing<M, A> {
  readonly chosen: ReadonlyArray<A>;
  readonly onChosen: (rows: ReadonlyArray<A>) => M;
  /** Those that nobody can choose, such as one that is wrong, have a box all the same. */
  readonly isOff?: (row: A) => boolean;
  readonly texts: { readonly all: string; readonly none: string; readonly choose: (name: string) => string };
  readonly name: (row: A) => string;
}

/** Rows of which there may be none come with what is said then. */
type Rows<A> =
  | { readonly rows: Array.NonEmptyReadonlyArray<A>; readonly empty?: never }
  | { readonly rows: ReadonlyArray<A>; readonly empty: Nothing };

const AllChosen = <M, A>(
  h: Html.H<M>,
  rows: ReadonlyArray<A>,
  { chosen, isOff = () => false, onChosen, texts }: Choosing<M, A>,
) => {
  // Some that are chosen may be in another part of the list, and stay so.
  const elsewhere = Array.difference(chosen, rows);
  const here = Array.intersection(chosen, rows);
  const open = Array.filter(rows, (row) => !isOff(row));
  const isAll = open.length > 0 && here.length === open.length;
  return BareCheck(h, {
    label: isAll ? texts.none : texts.all,
    isChecked: isAll,
    isPartly: !isAll && here.length > 0,
    isOff: open.length === 0,
    onToggle: (isChecked) => onChosen(isChecked ? [...elsewhere, ...open] : elsewhere),
  });
};

export const Table = <M, A, const Cells extends ReadonlyArray<Cell<M>>>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  {
    choosing,
    columns,
    current,
    empty,
    isFixed = false,
    key,
    rows,
    sums = [],
  }: Rows<A> & {
    readonly key: (row: A) => string;
    readonly columns: { readonly [Index in keyof Cells]: Column<A, Cells[Index]> };
    readonly choosing?: Choosing<M, A>;
    /** The key of the row that the page tells more about. */
    readonly current?: string | undefined;
    /** Figures to compare keep their columns on a narrow screen, where one moves the table instead. */
    readonly isFixed?: boolean;
    /** What stands below the last column, which has amounts. */
    readonly sums?: ReadonlyArray<Sum>;
  },
) => {
  const all: ReadonlyArray<Column<A, Cells[number]>> = columns;
  // On a narrow screen it stands beside the name of its row. What can be done with the row stands below.
  const last = Option.getOrUndefined(Array.findLastIndex(all, ({ name }) => name !== null));
  const isChosen = (row: A) => choosing !== undefined && Array.contains(choosing.chosen, row);
  return empty !== undefined && Array.isReadonlyArrayEmpty(rows)
    ? Empty(h, { ...empty, text: empty.text ?? common.nothing })
    : h.div.class("scroll").children(
        h.table.class("list", isFixed && "list-fixed").children(
          h.thead(
            h.tr(
              choosing !== undefined && h.td.class("tick").children(AllChosen(h, rows, choosing)),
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
              h.tr
                .key(key(row))
                .class(isChosen(row) && "row-chosen")
                .attr("aria-current", key(row) === current ? "true" : undefined)
                .children(
                  choosing !== undefined &&
                    h.td.class("tick").children(
                      BareCheck(h, {
                        label: choosing.texts.choose(choosing.name(row)),
                        isChecked: isChosen(row),
                        isOff: choosing.isOff?.(row) ?? false,
                        onToggle: (isChecked) =>
                          choosing.onChosen(
                            isChecked
                              ? [...choosing.chosen, row]
                              : Array.filter(choosing.chosen, (one) => !Equal.equals(one, row)),
                          ),
                      }),
                    ),
                  ...Array.map(all, (column, index) =>
                    (index === 0 ? h.th.attr("scope", "row") : h.td)
                      .key(`${index}`)
                      .class(
                        column.isNumber && "number",
                        column.isShort && "short",
                        index > 0 && index === last && "cell-beside",
                      )
                      // A narrow window has no head. There the name of the column stands before the cell.
                      .attr("data-name", column.name ?? undefined)
                      .children(column.cell(row)),
                  ),
                ),
            ),
          ),
          Array.isReadonlyArrayNonEmpty(sums) &&
            h.tfoot(
              ...Array.map(sums, ({ isTotal, label, value }) =>
                h.tr
                  .key(label)
                  .class(isTotal && "total")
                  .children(
                    h.th.attrs({ scope: "row", colspan: `${all.length - 1}` }).children(label),
                    h.td.class("number").children(value),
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
