/**
 * Lists that staff work with. A page says what is in the rows and by what they
 * can be put in order; the table, the order in the address, the boxes and the
 * keys follow from that. The first column is the way to what the row is about.
 */
import { Array, Option, Predicate, Schema, type Scope, Struct } from "effect";
import { Command, Component, UiSchema, type View } from "effect/ui";
import { Html, HtmlCommand, HtmlKeyboard } from "effect/ui/html";

import { BareCheck } from "#components/Control";
import { Icon } from "#components/Icon";
import { PatchAddress } from "#components/Searching";
import { Empty } from "#components/Show";
import { Totals } from "#components/Totals";
import type { Wording } from "#components/Words";
import type { Money } from "#domain/Money";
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
  /** Whether it says of a row what the last column says too. A block on a narrow screen has that once. */
  readonly isSaid?: (row: A) => boolean;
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

/** The head of a column. A press on one by which the list can be put in order does that, and another turns it round. */
const Title = <By extends string>(
  h: H,
  { by, isNumber = false, name }: { readonly by?: By; readonly isNumber?: boolean; readonly name: string },
  sorting: Sorting<By> | undefined,
) => {
  const cell = h.th
    .key(name)
    .attr("scope", "col")
    .class(isNumber && "number");
  if (by === undefined || sorting === undefined) return cell.children(name);
  const { now, pressed } = sorting;
  const isNow = now.by === by;
  return cell.attr("aria-sort", isNow ? (now.isDescending ? "descending" : "ascending") : undefined).children(
    h.button
      .class("sorts")
      .attr("type", "button")
      .on("click", () => Message.Sorted({ order: pressed(by) }))
      .children(name, isNow && Icon(h, now.isDescending ? "down" : "up")),
  );
};

/** Rows that have a page each. It stands within `Several`, which has what is chosen of them. */
export const List = <M, A extends { readonly id: string }, By extends string>(
  h: Html.H<M>,
  words: Wording,
  { sales: { several } }: StaffTexts,
  {
    about,
    columns: possible,
    empty,
    first,
    href,
    label,
    name,
    open,
    rows,
    sorting,
    total = [],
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
    /** The last of them, an amount or a state, stands beside the name of its row on a narrow screen. */
    readonly columns: ReadonlyArray<Column<A, By> | false>;
    /** What is said when there are no rows. */
    readonly empty?: string;
    /** For a list that people can put in order. */
    readonly sorting?: Sorting<By>;
    /**
     * The row that is open beside the list, for one whose rows open there. It
     * opens as the rows are gone through, and the page stays as it is.
     */
    readonly open?: string | null | undefined;
    /** What the amounts in the last column come to in the whole list, of which these rows are a part. */
    readonly total?: ReadonlyArray<Money>;
  },
) => {
  if (Array.isReadonlyArrayEmpty(rows)) return Empty(h, { text: empty ?? words.messages.common.nothing });
  const ids = Array.map(rows, Struct.get("id"));
  const columns = Array.filter(possible, (column) => column !== false);
  const draw: Draw = (within, chosen) =>
    within.table
      .class("list")
      .attr("aria-label", label)
      .children(
        within.thead(
          within.tr(
            chosen !== null &&
              within.td.class("tick").children(
                BareCheck(within, {
                  label: chosen.length === ids.length ? several.none : several.all,
                  isChecked: chosen.length === ids.length,
                  isPartly: chosen.length > 0 && chosen.length < ids.length,
                  onToggle: (isChecked) => Message.Chose({ ids: isChecked ? ids : [] }),
                }),
              ),
            Title(within, first, sorting),
            ...Array.map(columns, (column) => Title(within, column, sorting)),
          ),
        ),
        within.tbody(
          ...Array.map(rows, (row) => {
            const page = href(row);
            const isChosen = chosen !== null && Array.contains(chosen, row.id);
            return within.tr
              .key(row.id)
              .class(isChosen && "row-chosen", row.id === open && "row-open")
              .children(
                chosen !== null &&
                  within.td.class("tick").children(
                    BareCheck(within, {
                      label: several.choose(name(row)),
                      isChecked: isChosen,
                      onToggle: (isChecked) =>
                        Message.Chose({
                          ids: isChecked ? [...chosen, row.id] : Array.filter(chosen, (id) => id !== row.id),
                        }),
                    }),
                  ),
                within.th.attr("scope", "row").children(
                  page === null
                    ? name(row)
                    : (open === undefined ? within.a : opensBeside(within.a, () => Message.Opened({ id: row.id })))
                        .ref(Row.at(row.id))
                        .attrs({ href: page, "aria-current": row.id === open ? "true" : undefined })
                        .on("focus", () => Message.Reached({ id: row.id }))
                        .children(name(row)),
                  ...(about?.(within, row) ?? []),
                ),
                ...Array.map(columns, ({ cell, isNumber = false, isSaid, name: column }, index) =>
                  within.td
                    .key(column)
                    .class(
                      isNumber && "number",
                      index === columns.length - 1 && "cell-beside",
                      isSaid?.(row) === true && "cell-said",
                    )
                    .attr("data-name", column)
                    .children(cell(within, row)),
                ),
              );
          }),
        ),
        Array.isReadonlyArrayNonEmpty(total) &&
          Totals(within, words, columns.length + (chosen === null ? 1 : 2), total),
      );
  // Several lists may stand on a page, each with a name of its own.
  return Rows(h, { key: label, props: { ids, draw, ...(open === undefined ? {} : { open }) } });
};
