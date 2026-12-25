/** A list whose rows people put into another order, by the grip that each of them has (`Sorting.ts`). */
import { Array, identity } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { SortableList } from "effect/ui/kit";

import { IconButton } from "./Button.ts";
import { arranged } from "./Form.ts";
import { placeSaid } from "./Sorting.ts";
import { Table } from "./Table.ts";
import type { Wording } from "./Words.ts";

export const SortedTable = <M, A, const Cells extends ReadonlyArray<View.Children<M>[number]>>(
  h: Html.H<M>,
  words: Wording,
  {
    isOff = false,
    name,
    onOrder,
    order = [],
    ...said
  }: Omit<Parameters<typeof Table<M, A, Cells>>[2], "sorting"> & {
    readonly rows: ReadonlyArray<A>;
    /** The keys as somebody has just put them, if it is so. What has been added since stands after them. */
    readonly order?: ReadonlyArray<string> | undefined;
    /** What a row is called for whoever only hears it. */
    readonly name: (row: A) => string;
    /** What is sent when a row has left its place, with all keys in the order of now. */
    readonly onOrder: (keys: ReadonlyArray<string>) => M;
    /** Whoever may not change the order sees it all the same. */
    readonly isOff?: boolean;
  },
) => {
  const { key } = said;
  const rows = Array.dedupe([
    ...Array.flatMap(order, (id) => Array.filter(said.rows, (row) => key(row) === id)),
    ...said.rows,
  ]);
  const table = { ...said, rows };
  if (isOff || rows.length < 2) return Table(h, words, table);
  const placed = Array.map(rows, (row) => ({ id: key(row), name: name(row) }));
  const keys = Array.map(placed, ({ id }) => id);
  return SortableList(h, {
    props: { items: keys },
    onEmit: ({ from, to }) => onOrder(arranged({ path: "", value: keys, set: identity }, from, to)),
    view: ({ announcement, handle, item, list, status }) =>
      h.div.children(
        Table(h, words, {
          ...table,
          sorting: {
            body: list(h.tbody),
            row: (row) => item({ element: h.tr, id: key(row) }),
            grip: (row) =>
              handle({
                element: IconButton(h, {
                  icon: "drag",
                  label: words.messages.common.places.grip(name(row)),
                  isBare: true,
                }),
                id: key(row),
              }),
          },
        }),
        status(h.p.class("unseen")).children(placeSaid(words, placed, announcement)),
      ),
  });
};
