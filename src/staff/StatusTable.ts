/**
 * The statuses of one kind of record in the order of the operator, with how many records have each of them. Their order
 * and their meanings are changed there, and hold at once.
 */
import { Array, Option, pipe, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { BareSelect } from "#components/Control";
import { explain, Failure } from "#components/Failure";
import { GoingOn } from "#components/GoingOn";
import type { Tag } from "#components/Show";
import { SortedTable } from "#components/SortedTable";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import * as Wish from "#components/Wish";
import { type Wording, Words } from "#components/Words";

import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

type Asking<R> = Command.Unmatched<unknown, Failure, R, "Effect">;

/** What is changed in the table: the order, or what one of them means. */
const Change = Schema.Struct({
  ids: Schema.optionalKey(Schema.Array(Schema.String)),
  meanings: Schema.optionalKey(Schema.Array(Schema.Struct({ id: Schema.String, meaning: Schema.String }))),
});
type Change = typeof Change.Type;

const Message = UiSchema.TaggedEnum({
  Moved: { ids: Schema.Array(Schema.String) },
  Meant: { id: Schema.String, meaning: Schema.String },
  Saved: { isBack: Schema.Boolean },
  Failed: { change: Change, before: Change, failure: Failure },
  TookBack: {},
});

/** How they stand, as the server says. */
const standing = (statuses: ReadonlyArray<{ readonly id: string; readonly meaning: string }>): Required<Change> => ({
  ids: Array.map(statuses, ({ id }) => id),
  meanings: Array.map(statuses, ({ id, meaning }) => ({ id, meaning })),
});

/** What tells the statuses of one kind of record apart from those of another. */
export interface Kind<Id extends string, Own extends Id, Meaning extends string, S> {
  readonly nameOf: (words: Wording, status: S) => string;
  readonly badge: <M>(h: Html.H<M>, words: Wording, status: S) => ReturnType<typeof Tag<M>>;
  readonly meanings: {
    readonly all: ReadonlyArray<Meaning>;
    /** What a status can mean. Those that wsctl gives mean less. */
    readonly of: (id: Id) => ReadonlyArray<Meaning>;
    readonly names: (words: Wording) => Readonly<Record<Meaning, string>>;
    /** Whether something is due as long as a record is in a status that means this. */
    readonly isTimed: (meaning: Meaning) => boolean;
  };
  /** Whether the operator added a status, and can remove it. */
  readonly isOwn: (id: Id) => id is Own;
  readonly editing: (id: Id | "new") => string;
  readonly removing: (id: Own) => string;
}

export const make = <
  Id extends string,
  Own extends Id,
  Meaning extends string,
  S extends { readonly id: Id; readonly meaning: Meaning },
  SCode,
  Arranging,
  Changing,
>(
  name: string,
  status: Schema.Codec<S, SCode>,
  { badge, editing, isOwn, meanings, nameOf, removing }: Kind<Id, Own, Meaning, S>,
  asking: {
    readonly arrange: (ids: ReadonlyArray<Id>) => Asking<Arranging>;
    readonly edit: (status: S) => Asking<Changing>;
  },
) => {
  const { isTimed, names, of } = meanings;
  return Html.component({
    name,
    props: Schema.Struct({
      statuses: Schema.Array(status),
      /** How many records have each status, in the order of the statuses. */
      counts: Schema.Array(Schema.Int),
    }),
    model: Wish.Wish(Change),
    message: Message,
    reads: { words: Words, texts: Texts, visit: Visit, going: GoingOn },
  }).make({
    init: () => Wish.none,
    update: ($, message) => {
      const { model } = $;
      const { statuses } = $.props;
      const { going, words } = $.reads;
      const now = standing(statuses);
      const held = Wish.shown(now, model, going);
      const send = (change: Change, isBack: boolean) => {
        const wish = Wish.wished(now, model, going, change);
        const { before } = wish;
        const step = $.set({ ...wish, before: isBack ? null : before });
        const outcome = {
          onSuccess: () => Message.Saved({ isBack }),
          onFailure: (failure: Failure) => Message.Failed({ change, before, failure }),
        };
        const { ids, meanings: meant = [] } = change;
        if (ids !== undefined) {
          const ordered = Array.flatMap(ids, (id) => Array.filter(statuses, (each) => each.id === id));
          return step.run(asking.arrange(Array.map(ordered, (each) => each.id)).pipe(Command.match(outcome)));
        }
        // They change one at a time.
        return pipe(
          Array.findFirst(meant, (each) => !Array.contains(held.meanings, each)),
          Option.flatMap(({ id, meaning }) =>
            Option.all([
              Array.findFirst(statuses, (each) => each.id === id),
              Array.findFirst(meanings.all, (each) => each === meaning),
            ]),
          ),
          Option.match({
            onNone: () => model,
            onSome: ([one, meaning]) => step.run(asking.edit({ ...one, meaning }).pipe(Command.match(outcome))),
          }),
        );
      };
      return Message.match(message, {
        Moved: ({ ids }) => send({ ids }, false),
        Meant: ({ id, meaning }) =>
          send({ meanings: Array.map(held.meanings, (each) => (each.id === id ? { id, meaning } : each)) }, false),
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
      const { going, texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { setup, support } = texts;
      const { statuses: own } = setup;
      const { counts, statuses } = h.props;
      const { ids, meanings: meant } = Wish.shown(standing(statuses), wish, going);
      const isOff = !visit.may("settings.change");
      const known = Array.map(Array.zip(statuses, counts), ([one, count]) => ({
        count,
        one: pipe(
          Array.findFirst(meant, (each) => each.id === one.id),
          Option.flatMap(({ meaning }) => Array.findFirst(of(one.id), (each) => each === meaning)),
          Option.match({ onNone: () => one, onSome: (meaning) => ({ ...one, meaning }) }),
        ),
      }));
      const rows = Array.flatMap(ids, (id) => Array.filter(known, ({ one }) => one.id === id));
      return SortedTable(h, words, {
        rows,
        key: ({ one }) => one.id,
        name: ({ one }) => nameOf(words, one),
        onOrder: (order) => Message.Moved({ ids: order }),
        isOff,
        empty: { add: null },
        columns: [
          { name: setup.name, cell: ({ one }) => h.a.attr("href", editing(one.id)).children(badge(h, words, one)) },
          {
            name: own.meaning,
            cell: ({ one }) => {
              const possible = of(one.id);
              return isOff || possible.length < 2
                ? names(words)[one.meaning]
                : h.div.class("cell-field").children(
                    BareSelect(h, {
                      id: h.id(`meaning-${one.id}`),
                      name: `meaning-${one.id}`,
                      label: common.about(nameOf(words, one), own.meaning),
                      isRequired: true,
                      options: Array.map(possible, (value) => ({ value, label: names(words)[value] })),
                      value: one.meaning,
                      onPick: (meaning) => Message.Meant({ id: one.id, meaning }),
                    }),
                  );
            },
          },
          { name: own.set, cell: ({ one }) => (isOwn(one.id) ? own.byHand : own.byItself) },
          { name: own.isTimed, cell: ({ one }) => (isTimed(one.meaning) ? common.yes : common.no) },
          { name: own.count, isNumber: true, isBeside: true, cell: ({ count }) => words.format.number(count) },
          {
            name: null,
            cell: ({ one: { id }, one }) =>
              isOwn(id) && visit.may("settings.delete")
                ? h.a
                    .attrs({ href: removing(id), "aria-label": support.succession.remove(nameOf(words, one)) })
                    .children(common.remove)
                : null,
          },
        ],
      });
    },
  });
};
