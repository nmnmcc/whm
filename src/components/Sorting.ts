/**
 * Rows that people put into another order. Each has a grip, by which a mouse
 * or a finger drags it. Whoever uses the keyboard presses the grip, chooses a
 * place with the arrow keys and presses it again.
 */
import { Array, Option, pipe } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { SortableList, type SortableListAnnouncement } from "effect/ui/kit";

import { IconButton } from "./Button.ts";
import type { Wording } from "./Words.ts";

/** What has a place among others. */
interface Placed {
  readonly id: string;
  readonly name: string;
}

/** What happened to a row is only heard, as whoever sees the rows sees it. */
export const placeSaid = (
  { format, messages }: Wording,
  rows: ReadonlyArray<Placed>,
  announcement: SortableListAnnouncement | undefined,
): string | null => {
  const { places } = messages.common;
  return pipe(
    Option.fromUndefinedOr(announcement),
    Option.flatMap(({ _tag, count, id, position }) =>
      Option.map(
        Array.findFirst(rows, (each) => each.id === id),
        ({ name }) => {
          const place = format.count(position);
          const all = format.count(count);
          return _tag === "PickedUp"
            ? places.lifted(name)
            : _tag === "Cancelled"
              ? places.back(name, place, all)
              : places.place(name, place, all);
        },
      ),
    ),
    Option.getOrNull,
  );
};

export const Sorting = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  {
    moved,
    row,
    rows,
  }: {
    readonly rows: ReadonlyArray<Placed>;
    /** What is sent when a row has left its place for another. */
    readonly moved: (from: number, to: number) => M;
    /** What stands in a row beside its grip. */
    readonly row: (index: number) => C;
  },
) => {
  const { places } = words.messages.common;
  return SortableList(h, {
    props: { items: Array.map(rows, ({ id }) => id) },
    onEmit: ({ from, to }) => moved(from, to),
    view: ({ announcement, handle, item, list, status }) =>
      h.div.children(
        list(h.ul.class("sorting")).children(
          Array.map(rows, ({ id, name }, index) =>
            item({ element: h.li, id }).children(
              handle({ element: IconButton(h, { icon: "drag", label: places.grip(name), isBare: true }), id }),
              row(index),
            ),
          ),
        ),
        status(h.p.class("unseen")).children(placeSaid(words, rows, announcement)),
      ),
  });
};
