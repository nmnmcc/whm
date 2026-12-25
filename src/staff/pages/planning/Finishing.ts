/**
 * To-dos that are ticked off in a list. They leave it at once, so what stands
 * around the list tells of it, and knows how to take it back.
 */
import { Array, Option, Record, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { BareCheck } from "#components/Control";
import { explain, Failure } from "#components/Failure";
import { GoingOn } from "#components/GoingOn";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import * as Wish from "#components/Wish";
import { type Wording, Words } from "#components/Words";
import { TodoId } from "#domain/Ids";
import { TodosDone, type TodoView } from "#domain/Todos";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

export class SettleTodos extends UiHttpApi.CommandService<SettleTodos>()("staff/SettleTodos", {
  ...commands,
  group: "planning",
  endpoint: "settleTodos",
}) {}

const Message = UiSchema.TaggedEnum({
  Settled: TodosDone.fields,
  /** What it was is not said here, as a subscription goes on with the message that it began with. */
  TookBack: { key: Schema.String },
  Undone: {},
  Failed: { failure: Failure },
});

const Settling = Component.sharedKey({
  name: "Finishing",
  schema: Schema.Null,
  message: Message,
  receives: ["Settled"],
});

const Scope = Html.component({
  name: "Finishing",
  props: Schema.Struct({}),
  model: Schema.Struct({
    /** What was done here can be taken back as long as it is told. */
    settled: Schema.Record(Schema.String, TodosDone),
  }),
  message: Message,
  reads: { words: Words, texts: Texts },
  shares: { key: Settling, value: () => null, schema: Schema.Null, receives: ["Settled"] },
}).make({
  init: () => ({ settled: {} }),
  update: {
    Settled: ($, { isDone, todos }) => {
      const { texts, words } = $.reads;
      // What was settled at once is taken back at once, and is known by all of it.
      const key = Array.join(todos, " ");
      return $.set({ settled: Record.set($.model.settled, key, { isDone, todos }) }).send(
        ToastProvider,
        undoable(words, key, isDone ? texts.overview.queue.finished : undefined),
      );
    },
    TookBack: ($, { key }) =>
      Option.match(Record.get($.model.settled, key), {
        onNone: () => $.set($.model),
        onSome: ({ isDone, todos }) =>
          $.set({ settled: Record.remove($.model.settled, key) }).run(
            SettleTodos.make({ payload: { isDone: !isDone, todos } }).pipe(
              Command.match({
                onSuccess: () => Message.Undone(),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          ),
      }),
    Undone: ($) => $.set($.model).send(ToastProvider, told($.reads.words.messages.common.undone)),
    Failed: ($, { failure }) => $.set($.model).send(ToastProvider, told(explain(failure, $.reads.words))),
  },
  subscriptions: ({ model: { settled } }) =>
    Array.map(Record.keys(settled), (key) => undone(key, () => Message.TookBack({ key }))),
  parts: () => ({}),
});

/** Stands around a list in which to-dos are ticked off. */
export const Finishing = <M, C extends View.Children<M>[number]>(h: Html.H<M>, list: C) =>
  Scope(h, { props: {}, view: () => h.div.class("as-is").children(list) });

const Tick = Schema.Struct({ isDone: Schema.optionalKey(Schema.Boolean) });

const Ticking = UiSchema.TaggedEnum({
  Pressed: { isDone: Schema.Boolean },
  Done: { isDone: Schema.Boolean },
  Failed: { change: Tick, before: Tick, failure: Failure },
});

/** The box before a to-do, which is ticked once that is done. */
export const TodoTick = Html.component({
  name: "TodoTick",
  props: Schema.Struct({ id: TodoId, title: Schema.String, isDone: Schema.Boolean }),
  model: Wish.Wish(Tick),
  message: Ticking,
  reads: { words: Words, texts: Texts, going: GoingOn },
}).make({
  init: () => Wish.none,
  update: {
    Pressed: ($, { isDone }) => {
      const change = { isDone };
      const wish = Wish.wished({ isDone: $.props.isDone }, $.model, $.reads.going, change);
      return $.set(wish).run(
        SettleTodos.make({ payload: { isDone, todos: [$.props.id] } }).pipe(
          Command.match({
            onSuccess: () => Ticking.Done({ isDone }),
            onFailure: (failure) => Ticking.Failed({ change, before: wish.before, failure }),
          }),
        ),
      );
    },
    Done: ($, { isDone }) =>
      $.set(Wish.granted($.model, $.reads.going)).send(Settling, Message.Settled({ isDone, todos: [$.props.id] })),
    Failed: ($, { before, change, failure }) =>
      $.set(Wish.refused($.model, $.reads.going, change, before)).send(
        ToastProvider,
        told(explain(failure, $.reads.words)),
      ),
  },
  view: (h, wish) =>
    BareCheck(h, {
      label: h.reads.texts.planning.todos.tick(h.props.title),
      isChecked: Wish.shown({ isDone: h.props.isDone }, wish, h.reads.going).isDone,
      isOff: wish.underway > 0,
      onToggle: (isDone) => Ticking.Pressed({ isDone }),
    }),
});

/** How many of the steps of a to-do are done. */
export const progressOf = ({ format }: Wording, steps: TodoView["steps"]) =>
  `${format.number(Array.countBy(steps, ({ doneAt }) => doneAt !== null))} / ${format.number(steps.length)}`;

const FinishAll = Action.make("FinishAll", TodosDone.fields.todos, {
  command: SettleTodos,
  args: (todos) => ({ payload: { isDone: true, todos } }),
});

const Pressing = UiSchema.TaggedEnum({ Done: {} });

/** Ticks off all that are chosen. */
export const FinishButton = Html.component({
  name: "FinishButton",
  props: Schema.Struct({ todos: TodosDone.fields.todos }),
  model: Schema.Null,
  message: Pressing,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: { Done: ($) => $.send(Settling, Message.Settled({ isDone: true, todos: $.props.todos })) },
  view: (h) =>
    FinishAll(h, {
      props: { subject: h.props.todos, label: h.reads.texts.overview.queue.finish, look: "text" },
      onEmit: { Done: () => Pressing.Done() },
    }),
});
