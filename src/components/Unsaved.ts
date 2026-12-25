/**
 * Keeps what was entered and not sent from being lost: whoever is about to
 * leave a page with such a form is asked first. The forms tell of themselves,
 * so that no page has to think of it.
 */
import { Array, Context, Effect, Exit, Option, pipe, Schema, Scope, Stream } from "effect";
import { Command, Component, Router, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { Doubting } from "./Doubt.ts";
import { Words } from "./Words.ts";

/**
 * What is lost with a step: nothing, what is kept for as long as the window is open, what is on the page, or what is in
 * front of it and goes with any step.
 */
export const Holding = Schema.Literals(["nothing", "window", "page", "front"]);
export type Holding = typeof Holding.Type;

/** A step that was stopped, and whether it leads to another page, and not only to another view of this one. */
const Step = Schema.Struct({ attempt: Router.Attempt, isElsewhere: Schema.Boolean });
type Step = typeof Step.Type;

const Message = UiSchema.TaggedEnum({
  Told: { holds: Holding },
  Tried: { step: Step },
  Waited: {},
  Stayed: {},
  Left: {},
  Gone: {},
});

const pathOf = (href: string) => new URL(href, "https://here.invalid").pathname;

/**
 * Stops every step, and tells of it at once. What is sent often leads to another page before its form has told that
 * nothing is unsaved any more, which ends this: a step that still waited to be told of would be lost with it.
 */
const holding = Subscription.direct(
  "unsaved",
  undefined,
  null,
  (
    context: Context.Context<Router.Router>,
    { emit }: Subscription.DirectControls<null, typeof Message.Type>,
  ): (() => void) => {
    const router = Context.get(context, Router.Router);
    const scope = Scope.makeUnsafe();
    const hold = router.block("unsaved", (attempt) => {
      const isElsewhere = attempt._tag !== "Navigate" || pathOf(attempt.href) !== pathOf(router.location().url);
      emit(Message.Tried({ step: { attempt, isElsewhere } }));
    });
    Effect.runSync(Scope.provide(hold, scope));
    return () => Effect.runSync(Scope.close(scope, Exit.void));
  },
);

/** Whether it leads out of what this window has open. */
const isOutside = (attempt: Router.Attempt) =>
  attempt._tag === "Load" || (attempt._tag === "Navigate" && URL.canParse(attempt.href));

/** The browser takes the way back and the way to other sites some time later, and would be stopped again until then. */
const isTakenLater = (attempt: Router.Attempt) => attempt._tag === "Go" || isOutside(attempt);

const moving = Subscription.make(
  "moving",
  Stream.unwrap(Router.Router.useSync(({ changes }) => Stream.drop(changes, 1))).pipe(Stream.map(() => Message.Gone())),
);

/** What stops the most steps comes last. */
const most = (told: ReadonlyArray<Holding>): Holding =>
  pipe(
    Array.findLast(Holding.literals, (one) => Array.contains(told, one)),
    Option.getOrElse(() => "nothing" as const),
  );

/** Closing the window is no step that anybody hears of. The browser asks then, as long as there is something to stop. */
const stops = (holds: Holding, { attempt, isElsewhere }: Step) =>
  ({ nothing: false, window: isOutside(attempt), page: isElsewhere, front: true })[holds];

export const Unsaved = Component.define({
  name: "Unsaved",
  props: Schema.Struct({
    /** Whether it is around something in front of a page, which goes with any step. What is around the page asks for it. */
    isInFront: Schema.Boolean,
    /** What that is called, for the forms in it. */
    title: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
  model: Schema.Struct({
    holds: Holding,
    /** The step that was stopped and waits. */
    asked: Schema.NullOr(Step),
    /**
     * Whether somebody is asked about it. A step that a sent form leads to is stopped too, until the form has told with
     * the next drawing that nothing is lost: nobody is asked about that one, not even for a moment.
     */
    isAsking: Schema.Boolean,
    /** The step that is let through. */
    passes: Schema.NullOr(Router.Attempt),
  }),
  message: Message,
  shares: {
    value: ({
      model,
      props: { title = null },
    }: {
      readonly model: { readonly holds: Holding; readonly asked: Step | null; readonly isAsking: boolean };
      readonly props: { readonly title?: string | null };
    }) => ({
      title,
      isHolding: model.holds !== "nothing",
      isStopped: model.asked !== null,
      // What the window keeps is on the page as well.
      asksFor: model.asked === null || !model.isAsking ? "nothing" : model.holds === "window" ? "page" : model.holds,
    }),
    schema: Schema.Struct({
      title: Schema.NullOr(Schema.String),
      /** Whether something is not saved. */
      isHolding: Schema.Boolean,
      /** Whether a step waits, asked about yet or not. */
      isStopped: Schema.Boolean,
      /** What somebody is asked whether to leave. */
      asksFor: Holding,
    }),
    receives: ["Stayed", "Left"],
    collects: { schema: Holding, onChange: (told) => Message.Told({ holds: most(told) }) },
  },
  reads: {
    around: {
      provider: "self",
      optional: true,
      report: ({ holds }): Holding => (holds === "nothing" || holds === "window" ? holds : "front"),
    },
  },
}).make({
  init: () => ({ holds: "nothing", asked: null, isAsking: false, passes: null }),
  update: ($, message) => {
    const { asked } = $.model;
    /** Lets a step through that was stopped. Another one that waits for an answer goes on waiting. */
    const go = (step: Step, holds = $.model.holds) => {
      const { attempt } = step;
      const taken = Router.Retry.make({ attempt });
      const isThat = step === asked;
      return $.set({ holds, asked: isThat ? null : asked, isAsking: !isThat && $.model.isAsking, passes: attempt }).run(
        isTakenLater(attempt) ? Command.asNoop(taken) : Command.map(taken, () => Message.Gone()),
      );
    };
    return Message.match(message, {
      // What a step was stopped for may be saved by now, and then there is nothing to ask about.
      Told: ({ holds }) => (asked === null || stops(holds, asked) ? { ...$.model, holds } : go(asked, holds)),
      Tried: ({ step }) =>
        stops($.model.holds, step)
          ? $.set({ ...$.model, asked: step }).run(HtmlCommand.waitForPaint(() => Message.Waited()))
          : go(step),
      Waited: () => ({ ...$.model, isAsking: asked !== null }),
      Stayed: () => ({ ...$.model, asked: null, isAsking: false }),
      Left: () => (asked === null ? $.model : go(asked)),
      Gone: () => ({ ...$.model, passes: null }),
    });
  },
  subscriptions: ({ model: { holds, passes }, props: { isInFront } }) => [
    !isInFront && holds !== "nothing" && passes === null && holding,
    passes !== null && isTakenLater(passes) && moving,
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
    const { label, question } = words.messages.common.discarding;
    return Doubting(h, words, {
      doubt: { question },
      isBad: true,
      isOpen: unsaved.asksFor === h.props.of,
      label,
      onClosed: Message.Stayed(),
      onConfirmed: Message.Left(),
    });
  },
});
