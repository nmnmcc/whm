/**
 * Lists that staff work with. A page says what is in the rows and by what they
 * can be put in order; the table, the order in the address, the boxes and the
 * keys follow from that. The first column is the way to what the row is about.
 */
import { DataTable } from "@nmnmcc/material/extended/DataTable";
import { Array, Option, Predicate, Schema, type Scope, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema, type View } from "effect/ui";
import { Html, HtmlCommand, HtmlKeyboard } from "effect/ui/html";

import { PatchAddress } from "#components/Searching";
import type { Wording } from "#components/Words";
import type { Sorting } from "#domain/Page";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { opening, opensBeside } from "./Panes.ts";
import { Chosen, Chose } from "./Several.ts";

const Message = UiSchema.TaggedEnum({
  /** A row has got the focus. */
  Reached: { id: Schema.String },
  /** Someone goes on from there. */
  Moved: { to: Schema.Literals(["first", "previous", "next", "last"]) },
  Settled: {},
  /** The row with the focus is chosen, or is not any more. */
  Toggled: {},
  Chose: { ids: Schema.Array(Schema.String) },
  Sorted: { order: Schema.String },
  /** What a row is about is shown beside the list. */
  Opened: { id: Schema.String },
});
type Message = typeof Message.Type;

type H = Html.H<Message>;
/** What a cell shows. It has no controls, as what can be done with a row is on its page or in the bar. */
type Shown = View.Content<Message> | string | null;

export interface Column<A, By> {
  readonly name: string;
  readonly cell: (h: H, row: A) => Shown;
  /** By what the list is put in order once someone presses the head of the column. */
  readonly by?: By;
  /** Numbers stand at the end, so that their digits are below each other. */
  readonly isNumber?: boolean;
  /** Its name stands before each cell on a narrow screen, where the head is far away. */
  readonly needsName?: boolean;
  /** On a narrow screen it stands beside the name of the row. */
  readonly isBeside?: boolean;
}

type Draw = (h: H, chosen: ReadonlyArray<string> | null) => View.Content<Message, Scope.Scope>;

const Row = Html.ref("Row", "a");

const keys = HtmlKeyboard.shortcuts([
  { key: "ArrowDown", message: Message.Moved({ to: "next" }), repeat: true },
  { key: "ArrowUp", message: Message.Moved({ to: "previous" }), repeat: true },
  { key: "j", message: Message.Moved({ to: "next" }), repeat: true },
  { key: "k", message: Message.Moved({ to: "previous" }), repeat: true },
  { key: "Home", message: Message.Moved({ to: "first" }) },
  { key: "End", message: Message.Moved({ to: "last" }) },
  { key: "x", message: Message.Toggled() },
]);

/** The rows, with the keys that lead through them. */
const Rows = Html.component({
  name: "Rows",
  props: Schema.Struct({
    ids: Schema.Array(Schema.String),
    /** The row that is open beside the list. Without that, nothing opens there. */
    open: Schema.optionalKey(Schema.NullOr(Schema.String)),
    draw: Schema.declare((draw): draw is Draw => Predicate.isFunction(draw)),
  }),
  model: Schema.Struct({ at: Schema.NullOr(Schema.String) }),
  message: Message,
  reads: { chosen: Chosen },
})
  .make({
    init: () => ({ at: null }),
    update: ($, message) => {
      const { ids, open } = $.props;
      const { chosen } = $.reads;
      const { at } = $.model;
      return Message.match(message, {
        Reached: ({ id }) => ({ at: id }),
        Moved: ({ to }) => {
          const last = ids.length - 1;
          const now = Option.getOrElse(
            Array.findFirstIndex(ids, (id) => id === (at ?? open)),
            () => -1,
          );
          const next = { first: 0, previous: Math.max(0, now - 1), next: Math.min(last, now + 1), last }[to];
          return Option.match(Array.get(ids, next), {
            onNone: () => $.model,
            onSome: (id) => {
              const moved = $.set($.model).run(HtmlCommand.focus(Row.at(id), () => Message.Settled()));
              return open === undefined ? moved : moved.run(opening(id));
            },
          });
        },
        Opened: ({ id }) => $.run(opening(id)),
        Settled: () => $.model,
        Toggled: () =>
          chosen === null || at === null || !Array.contains(ids, at)
            ? $.model
            : $.send(
                Chosen,
                Chose({
                  ids: Array.contains(chosen, at) ? Array.filter(chosen, (id) => id !== at) : [...chosen, at],
                }),
              ),
        Chose: ({ ids: next }) => $.send(Chosen, Chose({ ids: next })),
        // Another order begins with its first entry.
        Sorted: ({ order }) =>
          $.run(PatchAddress.make({ patch: { order, before: undefined }, isStep: false }).pipe(Command.asNoop)),
      });
    },
    view: (h) =>
      h.div.class("records").on("keydown", keys, { preventDefault: true }).children(h.props.draw(h, h.reads.chosen)),
  })
  .pipe(Component.provide(PatchAddress.layer));

/** What stands in a cell. A press on it leads where it leads and chooses nothing, as only the box does. */
const Cell = (h: H, { isBeside, name, needsName }: Pick<Column<never, never>, "isBeside" | "name" | "needsName">) =>
  h.div
    .class("cell")
    .attrs({ "data-name": needsName === true ? name : undefined, "data-beside": isBeside === true ? "" : undefined })
    .on("click", () => undefined);

/** Rows that have a page each. It stands within `Several`, which has what is chosen of them. */
export const List = <M, A extends { readonly id: string }, By extends string>(
  h: Html.H<M>,
  words: Wording,
  { sales: { several } }: StaffTexts,
  {
    about,
    columns,
    empty,
    first,
    href,
    label,
    name,
    open,
    rows,
    sorting,
  }: {
    /** What the list is of, for screen readers. */
    readonly label: string;
    readonly rows: ReadonlyArray<A>;
    /** What a row is called. */
    readonly name: (row: A) => string;
    /** The page of a row, unless whoever looks may not open it. */
    readonly href: (row: A) => string | null;
    /** The column of the names. */
    readonly first: Pick<Column<A, By>, "by" | "name">;
    /** What stands beside or below the name. */
    readonly about?: (h: H, row: A) => ReadonlyArray<Shown>;
    readonly columns: ReadonlyArray<Column<A, By>>;
    /** What is said when there are no rows. */
    readonly empty?: string;
    /** For a list that people can put in order. */
    readonly sorting?: Sorting<By>;
    /**
     * The row that is open beside the list, for one whose rows open there. It
     * opens as the rows are gone through, and the page stays as it is.
     */
    readonly open?: string | null | undefined;
  },
) => {
  if (Array.isReadonlyArrayEmpty(rows)) return h.p.class("empty").children(empty ?? words.messages.common.nothing);
  const sortable = Array.flatMap([first, ...columns], ({ by }) => (by === undefined ? [] : [by]));
  const draw: Draw = (within, chosen) =>
    DataTable(within, {
      label,
      density: -2,
      rowId: ({ id }) => id,
      columns: [
        {
          id: first.by ?? first.name,
          header: first.name,
          sortable: first.by !== undefined,
          value: name,
          cell: (row) => {
            const page = href(row);
            return Cell(within, { name: first.name }).children(
              page === null
                ? name(row)
                : (open === undefined ? within.a : opensBeside(within.a, () => Message.Opened({ id: row.id })))
                    .ref(Row.at(row.id))
                    .attrs({ href: page, "aria-current": row.id === open ? "true" : undefined })
                    .on("focus", () => Message.Reached({ id: row.id }))
                    .children(name(row)),
              ...(about?.(within, row) ?? []),
            );
          },
        },
        ...Array.map(columns, (column) => ({
          id: column.by ?? column.name,
          header: column.name,
          numeric: column.isNumber === true,
          sortable: column.by !== undefined,
          value: () => null,
          cell: (row: A) => Cell(within, column).children(column.cell(within, row)),
        })),
      ],
      strings: { selectAll: several.all, selectRow: several.choose },
      ...(chosen === null
        ? {}
        : { selected: chosen, onSelect: (ids: ReadonlyArray<string>) => Message.Chose({ ids }) }),
      result: AsyncResult.success({ rows, total: rows.length }),
      request: {
        page: 0,
        pageSize: null,
        sort:
          sorting === undefined
            ? null
            : { column: sorting.now.by, direction: sorting.now.isDescending ? "descending" : "ascending" },
      },
      onRequest: ({ sort }) =>
        Option.match(
          Option.flatMap(Option.fromUndefinedOr(sorting), ({ now, pressed }) =>
            // The table lets go of a column that is pressed for the third time. A list always has an order.
            Option.map(
              Array.findFirst(sortable, (by) => by === (sort?.column ?? now.by)),
              pressed,
            ),
          ),
          { onNone: () => Message.Settled(), onSome: (order) => Message.Sorted({ order }) },
        ),
    });
  // Several lists may stand on a page, each with a name of its own.
  return Rows(h, {
    key: label,
    props: { ids: Array.map(rows, Struct.get("id")), draw, ...(open === undefined ? {} : { open }) },
  });
};
