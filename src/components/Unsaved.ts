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

const Attempted = Schema.Struct({ attempt: Router.Attempt, isElsewhere: Schema.Boolean });

const pathOf = (href: string) => new URL(href, "https://here.invalid").pathname;

/** Stops every step, and tells whether it leads to another page, and not only to another view of this one. */
const tried = <M>(message: (tried: typeof Attempted.Type) => M) =>
  Subscription.make("unsaved", null, () =>
    Stream.callback<typeof Attempted.Type, never, Router.Router>((queue) =>
      Router.Router.use((router) =>
        router.block("unsaved", (attempt) => {
          Queue.offerUnsafe(queue, {
            attempt,
            isElsewhere: attempt._tag !== "Navigate" || pathOf(attempt.href) !== pathOf(router.location().url),
          });
        }),
      ),
    ).pipe(Stream.map(message)),
  );

/**
 * Takes a step that was stopped. What stops steps lets go only after the update
 * that ends it, as a busy browser puts off what need not be done at once.
 */
const passing = <M>(attempt: Router.Attempt, message: M) =>
  Subscription.make("passing", null, () =>
    Stream.fromEffect(
      Router.Router.use((router) =>
        Effect.yieldNow.pipe(
          Effect.repeat({ while: router.blocked }),
          Effect.andThen(router.retry(attempt)),
          Effect.as(message),
        ),
      ),
    ),
  );

const Message = UiSchema.TaggedEnum({
  Told: { holds: Holding },
  Tried: Attempted.fields,
  Stayed: {},
  Left: {},
  Gone: {},
});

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
    /** The step that is let through. */
    passes: Schema.NullOr(Router.Attempt),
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
  init: () => ({ holds: "nothing", asked: null, passes: null }),
  update: ($, message) => {
    /** Lets the step through that was stopped. */
    const go = (attempt: Router.Attempt) => ({ ...$.model, asked: null, passes: attempt });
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
  subscriptions: ({ model: { holds, passes }, props: { isInFront } }) => [
    !isInFront && holds !== "nothing" && passes === null && tried(Message.Tried),
    passes !== null && passing(passes, Message.Gone()),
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
