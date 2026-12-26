/** Lists of things that have the same columns. The first column names the thing of each row, unless another one does. */
import { Array, Equal, Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Sum } from "#localization/Sums";

import { BareCheck } from "./Control.ts";
import { Empty, type Nothing } from "./Show.ts";
import { TotalRow } from "./Totals.ts";
import type { Wording } from "./Words.ts";

export interface Column<A, C> {
  /** What the column is about. One with buttons has no name. */
  readonly name: string | null;
  readonly cell: (row: A) => C;
  /** Numbers stand at the end, so that their digits are below each other. */
  readonly isNumber?: boolean;
  /** A few words that stay in one line, such as a state. What is longer beside them gives way. */
  readonly isShort?: boolean;
  /** It stands beside the name of its row on a narrow screen, where otherwise the last column does. */
  readonly isBeside?: boolean;
  /** A box to tick stands below its name, and in a narrow window before it. */
  readonly isBox?: boolean;
  /** Whether it names the thing of its row although others stand before it. In a narrow window it comes first. */
  readonly isName?: boolean;
}

type Cell<M> = View.Children<M>[number];

/** A box before each row, and one above them for all. */
export interface Choosing<M, A> {
  readonly chosen: ReadonlyArray<A>;
  readonly onChosen: (rows: ReadonlyArray<A>) => M;
  /** Those that nobody can choose, such as one that is wrong, have a box all the same. */
  readonly isOff?: (row: A) => boolean;
  /** Whether two can be chosen at once, where that is not so for all, such as money in two currencies. */
  readonly areAlike?: (one: A, other: A) => boolean;
  readonly name: (row: A) => string;
}

/** An element that has something of its own already, before it stands in the table. */
type Begun<M, Tag extends "button" | "tbody" | "tr"> = Html.Element<
  M,
  never,
  Html.EventsOf<Tag>,
  HTMLElementTagNameMap[Tag],
  Tag
>;

/** Makes the rows of a list such that they can be dragged into another order (`SortedTable.ts`). */
export interface Sorting<M, A> {
  readonly body: Begun<M, "tbody">;
  readonly row: (of: A) => Begun<M, "tr">;
  /** By what a row is dragged. */
  readonly grip: (of: A) => Begun<M, "button">;
}

/** Whether nobody can choose it now. */
const isShut = <M, A>({ areAlike, chosen, isOff }: Choosing<M, A>, row: A): boolean =>
  isOff?.(row) === true ||
  (areAlike !== undefined && Option.exists(Array.head(chosen), (first) => !areAlike(first, row)));

const AllChosen = <M, A>(
  h: Html.H<M>,
  { several }: Wording["messages"]["common"],
  rows: ReadonlyArray<A>,
  choosing: Choosing<M, A>,
) => {
  const { areAlike, chosen, onChosen } = choosing;
  // Some that are chosen may be in another part of the list, and stay so.
  const elsewhere = Array.difference(chosen, rows);
  const here = Array.intersection(chosen, rows);
  const open = Array.filter(rows, (row) => !isShut(choosing, row));
  const isMixed =
    areAlike !== undefined && Array.some(open, (row) => !Array.every(open, (other) => areAlike(row, other)));
  // One that nobody can choose may be chosen already, and stays so.
  const isAll = here.length > 0 && Array.isReadonlyArrayEmpty(Array.difference(open, here));
  return BareCheck(h, {
    label: isAll ? several.none : several.all,
    isChecked: isAll,
    isPartly: !isAll && here.length > 0,
    isOff: open.length === 0 || isMixed,
    onToggle: (isChecked) => onChosen(isChecked ? [...elsewhere, ...open] : elsewhere),
  });
};

/** What a list shows of its rows. */
interface Shown<M, A, Cells> {
  readonly key: (row: A) => string;
  readonly columns: { readonly [Index in keyof Cells]: Column<A, Cells[Index]> };
  readonly choosing?: Choosing<M, A>;
  readonly sorting?: Sorting<M, A>;
  /** The key of the row that the page tells more about. */
  readonly current?: string | undefined;
  /** Figures to compare keep their columns on a narrow screen, where one moves the table instead. */
  readonly isFixed?: boolean;
  /** The columns are few and short, so that they stay beside each other in half a page too. */
  readonly isNarrow?: boolean;
  /** The columns are many, so that a window is too narrow for them sooner than for others. */
  readonly isBroad?: boolean;
  /**
   * What a table is about that has a column for each of many things. It can be wider than its page, and is moved
   * sideways then, with the keys as well, while the names of its rows stay in sight.
   */
  readonly moved?: string;
  /** What stands below the last column, which has amounts. */
  readonly sums?: ReadonlyArray<Sum>;
  /** What all of it comes to, such as time and amounts. */
  readonly total?: Array.NonEmptyReadonlyArray<string>;
  /** What the sum is called where "Total" does not say it. */
  readonly totalName?: string;
}

/** Rows that are always there. */
export const Rows = <M, A, const Cells extends ReadonlyArray<Cell<M>>>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  {
    choosing,
    columns,
    current,
    isBroad = false,
    isFixed = false,
    isNarrow = false,
    key,
    moved,
    rows,
    sorting,
    sums = [],
    total,
    totalName = common.total,
  }: Shown<M, A, Cells> & { readonly rows: Array.NonEmptyReadonlyArray<A> },
) => {
  const all: ReadonlyArray<Column<A, Cells[number]>> = columns;
  // On a narrow screen the name of a row has at its side what can be done with it, or else what it comes to. Those are the
  // first and the last column, unless one says otherwise.
  const naming = Option.getOrElse(
    Array.findFirstIndex(all, ({ isName = false }) => isName),
    () => 0,
  );
  const beside = Option.getOrElse(
    Array.findFirstIndex(all, ({ isBeside = false }) => isBeside),
    () => all.length - 1,
  );
  const isChosen = (row: A) => choosing !== undefined && Array.contains(choosing.chosen, row);
  const around = h.div.class(
    "scroll",
    isNarrow && "scroll-narrow",
    isBroad && "scroll-broad",
    moved !== undefined && "scroll-moved",
  );
  return (moved === undefined ? around : around.attrs({ tabindex: "0", role: "group", "aria-label": moved })).children(
    h.table.class("list", isFixed && "list-fixed").children(
      h.thead(
        h.tr(
          choosing !== undefined && h.td.class("tick").children(AllChosen(h, common, rows, choosing)),
          sorting !== undefined && h.td.class("grip"),
          ...Array.map(all, ({ isBox, isNumber, name }, index) =>
            name === null
              ? h.td.key(`${index}`)
              : h.th
                  .key(`${index}`)
                  .attr("scope", "col")
                  .class(isNumber && "number", isBox && "cell-box")
                  .children(name),
          ),
        ),
      ),
      (sorting === undefined ? h.tbody.attrs({}) : sorting.body).children(
        ...Array.map(rows, (row) =>
          (sorting === undefined ? h.tr.key(key(row)) : sorting.row(row))
            .class(isChosen(row) && "row-chosen")
            .attr("aria-current", key(row) === current ? "true" : undefined)
            .children(
              choosing !== undefined &&
                h.td.class("tick").children(
                  BareCheck(h, {
                    label: common.several.choose(choosing.name(row)),
                    isChecked: isChosen(row),
                    isOff: isShut(choosing, row),
                    onToggle: (isChecked) =>
                      choosing.onChosen(
                        isChecked
                          ? [...choosing.chosen, row]
                          : Array.filter(choosing.chosen, (one) => !Equal.equals(one, row)),
                      ),
                  }),
                ),
              sorting !== undefined && h.td.class("grip").children(sorting.grip(row)),
              ...Array.map(all, (column, index) =>
                (index === naming ? h.th.attr("scope", "row") : h.td)
                  .key(`${index}`)
                  .class(
                    column.isNumber && "number",
                    column.isShort && "short",
                    column.isBox && "cell-box",
                    index !== naming && index === beside && !column.isBox && "cell-beside",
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
      total !== undefined && TotalRow(h, all.length + (choosing === undefined ? 0 : 1), totalName, total),
    ),
  );
};

/** A list, or what is said when nothing is in it. */
export const Table = <M, A, const Cells extends ReadonlyArray<Cell<M>>>(
  h: Html.H<M>,
  words: Wording,
  {
    empty,
    rows,
    ...shown
  }: Shown<M, A, Cells> &
    (
      | { readonly rows: Array.NonEmptyReadonlyArray<A>; readonly empty?: never }
      /** Rows of which there may be none come with what is said then. */
      | { readonly rows: ReadonlyArray<A>; readonly empty: Nothing }
    ),
) =>
  Array.isReadonlyArrayNonEmpty(rows)
    ? Rows<M, A, Cells>(h, words, { rows, ...shown })
    : Empty(h, { ...empty, text: empty?.text ?? words.messages.common.nothing });

/** The page of a list after this one, if there is one. */
export const nextOf = <A extends { readonly id: string }>({
  entries,
  isLast,
}: {
  readonly entries: ReadonlyArray<A>;
  readonly isLast: boolean;
}): A["id"] | undefined =>
  isLast ? undefined : Option.getOrUndefined(Option.map(Array.last(entries), ({ id }) => id));
