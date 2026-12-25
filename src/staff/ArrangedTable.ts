/**
 * A table in the order of the operator, who drags its rows and changes what stands in them. Both hold at once, and can be
 * taken back.
 */
import { Array, Equal, Option, Schema } from "effect";
import { Command, type Component, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { GoingOn } from "#components/GoingOn";
import { SortedTable } from "#components/SortedTable";
import type { Column } from "#components/Table";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import * as Wish from "#components/Wish";
import { type Wording, Words } from "#components/Words";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

type Asking<R> = Command.Unmatched<unknown, Failure, R, "Effect">;

interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
  readonly visit: Component.Shared.Value<typeof Visit>;
}

export const make = <Row extends { readonly id: string }, Code, Arranging, Changing, Showing = never>(
  name: string,
  row: Schema.Codec<Row, Code>,
  {
    arrange,
    columns,
    edit,
    nameOf,
  }: {
    readonly nameOf: (words: Wording, row: Row) => string;
    /** What stands in the rows. A control sends the row as it shall be, and is off for whoever may not change it. */
    readonly columns: <M>(
      h: Html.H<M>,
      reads: Reads,
      change: { readonly isOff: boolean; readonly to: (row: Row) => M },
    ) => ReadonlyArray<Column<Row, View.Children<M, Showing>[number]>>;
    readonly arrange: (rows: ReadonlyArray<Row>) => Asking<Arranging>;
    readonly edit: (row: Row) => Asking<Changing>;
  },
) => {
  /** What is changed: the order, or one of the rows. */
  const Change = Schema.Struct({
    ids: Schema.optionalKey(Schema.Array(Schema.String)),
    rows: Schema.optionalKey(Schema.Array(row)),
  });
  type Change = typeof Change.Type;
  const Message = UiSchema.TaggedEnum({
    Moved: { ids: Schema.Array(Schema.String) },
    Changed: { row },
    Saved: { isBack: Schema.Boolean },
    Failed: { change: Change, before: Change, failure: Failure },
    TookBack: {},
  });
  /** How they stand, as the server says. */
  const standing = (rows: ReadonlyArray<Row>): Required<Change> => ({ ids: Array.map(rows, ({ id }) => id), rows });
  return Html.component({
    name,
    props: Schema.Struct({ rows: Schema.Array(row) }),
    model: Wish.Wish(Change),
    message: Message,
    reads: { words: Words, texts: Texts, visit: Visit, going: GoingOn },
  }).make({
    init: () => Wish.none,
    update: ($, message) => {
      const { model } = $;
      const { going, words } = $.reads;
      const now = standing($.props.rows);
      const held = Wish.shown(now, model, going);
      const send = (change: Change, isBack: boolean) => {
        const wish = Wish.wished(now, model, going, change);
        const { before } = wish;
        const step = $.set({ ...wish, before: isBack ? null : before });
        const outcome = {
          onSuccess: () => Message.Saved({ isBack }),
          onFailure: (failure: Failure) => Message.Failed({ change, before, failure }),
        };
        const { ids, rows = [] } = change;
        if (ids !== undefined) {
          const ordered = Array.flatMap(ids, (id) => Array.filter($.props.rows, (each) => each.id === id));
          return step.run(arrange(ordered).pipe(Command.match(outcome)));
        }
        // They change one at a time.
        return Option.match(
          Array.findFirst(rows, (each) => !Array.some(held.rows, (other) => Equal.equals(each, other))),
          { onNone: () => model, onSome: (one) => step.run(edit(one).pipe(Command.match(outcome))) },
        );
      };
      return Message.match(message, {
        Moved: ({ ids }) => send({ ids }, false),
        Changed: ({ row: changed }) =>
          send({ rows: Array.map(held.rows, (each) => (each.id === changed.id ? changed : each)) }, false),
        Saved: ({ isBack }) =>
          $.set(Wish.granted(model, going)).send(
            ToastProvider,
            isBack ? told(words.messages.common.undone) : undoable(words, name),
          ),
        Failed: ({ before, change, failure }) =>
          $.set(Wish.refused(model, going, change, before)).send(ToastProvider, told(explain(failure, words))),
        TookBack: () => (model.before === null ? model : send(model.before, true)),
      });
    },
    subscriptions: () => [undone(name, () => Message.TookBack())],
    view: (h, wish) => {
      const { going, ...reads } = h.reads;
      const { visit, words } = reads;
      const { ids, rows } = Wish.shown(standing(h.props.rows), wish, going);
      const isOff = !visit.may("settings.change");
      return SortedTable(h, words, {
        rows: Array.flatMap(ids, (id) => Array.filter(rows, (one) => one.id === id)),
        key: (one: Row) => one.id,
        name: (one) => nameOf(words, one),
        onOrder: (order) => Message.Moved({ ids: order }),
        isOff,
        empty: { add: null },
        columns: columns(h, reads, { isOff, to: (changed) => Message.Changed({ row: changed }) }),
      });
    },
  });
};
