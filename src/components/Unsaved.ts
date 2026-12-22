/**
 * Keeps what was entered and not sent from being lost: whoever is about to
 * leave a page with such a form is asked first. The forms tell of themselves,
 * so that no page has to think of it.
 */
import { Array, Effect, Option, pipe, Queue, Schema, Stream } from "effect";
import { Component, Router, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Doubting } from "./Doubt.ts";
import { Words } from "./Words.ts";

/** What goes when what holds it is left: nothing, what is on the page, or what is in front of it and goes with any step. */
export const Holding = Schema.Literals(["nothing", "page", "front"]);
type Holding = typeof Holding.Type;

const Message = UiSchema.TaggedEnum({
  Told: { holds: Holding },
  Tried: { attempt: Router.Attempt, isElsewhere: Schema.Boolean },
  Stayed: {},
  Left: {},
  Gone: {},
});

const pathOf = (href: string) => new URL(href, "https://here.invalid").pathname;

/**
 * Stops every step, and tells whether it leads to another page, and not only
 * to another view of this one. It begins anew with each step that is let
 * through, and stops all others until that one is taken: what held it lets go
 * only some time after the update, as a busy browser puts off what need not be
 * done at once.
 */
const holding = (turn: number, passes: Router.Attempt | null) =>
  Subscription.make("unsaved", turn, () =>
    Stream.callback<typeof Message.Type, never, Router.Router>((queue) =>
      Effect.gen(function* () {
        const router = yield* Router.Router;
        const hold = router.block("unsaved", (attempt) => {
          const isElsewhere = attempt._tag !== "Navigate" || pathOf(attempt.href) !== pathOf(router.location().url);
          Queue.offerUnsafe(queue, Message.Tried({ attempt, isElsewhere }));
        });
        if (passes !== null) {
          yield* Effect.scoped(Effect.andThen(hold, Effect.yieldNow)).pipe(Effect.repeat({ while: router.blocked }));
          yield* router.retry(passes);
          Queue.offerUnsafe(queue, Message.Gone());
          // The browser takes the way back and the way to other sites some time later, and would be stopped again.
          if (passes._tag !== "Navigate" || URL.canParse(passes.href))
            yield* Stream.runHead(Stream.drop(router.changes, 1));
        }
        yield* hold;
      }),
    ),
  );

const most = (told: ReadonlyArray<Holding>): Holding =>
  Array.contains(told, "front") ? "front" : Array.contains(told, "page") ? "page" : "nothing";

export const Unsaved = Component.define({
  name: "Unsaved",
  props: Schema.Struct({
    /** Whether it is around something in front of a page, which goes with any step. What is around the page asks for it. */
    isInFront: Schema.Boolean,
  }),
  model: Schema.Struct({
    holds: Holding,
    /** The step that waits for an answer. */
    asked: Schema.NullOr(Router.Attempt),
    /** The step that is let through, and how many there have been. */
    passes: Schema.NullOr(Router.Attempt),
    turn: Schema.Int,
  }),
  message: Message,
  shares: {
    value: ({ model }: { readonly model: { readonly holds: Holding; readonly asked: Router.Attempt | null } }) => ({
      asksFor: model.asked === null ? "nothing" : model.holds,
    }),
    /** What somebody is about to leave. */
    schema: Schema.Struct({ asksFor: Holding }),
    receives: ["Stayed", "Left"],
    collects: { schema: Holding, onChange: (told) => Message.Told({ holds: most(told) }) },
  },
  reads: {
    around: {
      provider: "self",
      optional: true,
      report: ({ holds }): Holding => (holds === "nothing" ? "nothing" : "front"),
    },
  },
}).make({
  init: () => ({ holds: "nothing", asked: null, passes: null, turn: 0 }),
  update: ($, message) => {
    /** Lets the step through that was stopped. */
    const go = (attempt: Router.Attempt) => ({
      ...$.model,
      asked: null,
      passes: attempt,
      turn: $.model.turn + 1,
    });
    return Message.match(message, {
      Told: ({ holds }) => ({ ...$.model, holds }),
      Tried: ({ attempt, isElsewhere }) => {
        const holds = most($.collected);
        return holds === "front" || (holds === "page" && isElsewhere) ? { ...$.model, asked: attempt } : go(attempt);
      },
      Stayed: () => ({ ...$.model, asked: null }),
      Left: () => pipe(Option.fromNullishOr($.model.asked), Option.match({ onNone: () => $.model, onSome: go })),
      Gone: () => ({ ...$.model, passes: null }),
    });
  },
  subscriptions: ({ model: { holds, passes, turn }, props: { isInFront } }) => [
    !isInFront && (holds !== "nothing" || passes !== null) && holding(turn, passes),
  ],
});

/** The question itself. It is drawn at what it is about, as nobody reaches the page behind a form in front of it. */
export const Question = Html.component({
  name: "Question",
  props: Schema.Struct({ of: Holding }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Stayed: {}, Left: {} }),
  reads: { words: Words, unsaved: Unsaved },
}).make({
  init: () => null,
  update: ($, message) => $.send(Unsaved, message),
  view: (h) => {
    const { unsaved, words } = h.reads;
    const { consequence, label, question } = words.messages.common.discarding;
    return Doubting(h, words, {
      doubt: { question, consequence },
      isBad: true,
      isOpen: unsaved.asksFor === h.props.of,
      label,
      onClosed: Message.Stayed(),
      onConfirmed: Message.Left(),
    });
  },
});
